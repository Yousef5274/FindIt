// Chat Manager - implements IChat (FR 7.1, 7.2, 7.4).
// A chat is opened by the Claim Service only after the owner passed the
// ownership check (FR 7.1). Both sides are anonymous: "Owner" and "Finder".
// Every message is masked before it is stored (FR 7.2).
const chatModel = require("./chat.model");
const maskingManager = require("../masking/masking.manager");
const notificationManager = require("../notification/notification.manager");
const { badRequest, forbidden, notFound } = require("../../../shared/errors");

const MAX_MESSAGE = 1000;
const ARCHIVE_AFTER_DAYS = 7; // FR 7.4

// IChat.openChat(ownerId, finderId, itemId) - pass a transaction client to open it inside it.
async function openChat({ ownerId, finderId, reportId, claimId }, client) {
    if (!ownerId || !finderId || ownerId === finderId) {
        return null;
    }

    return chatModel.openConversation({ reportId, claimId, ownerId, finderId }, client);
}

async function findMyConversation(user, conversationId) {
    const conversation = await chatModel.findConversation(conversationId);

    if (!conversation) {
        throw notFound("Chat not found.");
    }

    if (![conversation.participant_one, conversation.participant_two].includes(user.id)) {
        throw forbidden("This is not your chat.");
    }

    return conversation;
}

const roleIn = (conversation, userId) => (conversation.participant_one === userId ? "owner" : "finder");
const otherOf = (conversation, userId) => (conversation.participant_one === userId ? conversation.participant_two : conversation.participant_one);

async function myChats(user) {
    return chatModel.listForUser(user.id);
}

async function readChat(user, conversationId) {
    const conversation = await findMyConversation(user, conversationId);
    await chatModel.markRead(conversationId, user.id);

    return {
        id: conversation.id,
        status: conversation.status,
        itemName: conversation.item_name,
        myRole: roleIn(conversation, user.id),
        otherRole: roleIn(conversation, user.id) === "owner" ? "finder" : "owner",
        blockedByMe: conversation.blocked_by === user.id,
        closedAt: conversation.closed_at,
        messages: await chatModel.listMessages(conversationId, user.id)
    };
}

// IChat.sendMessage(threadId, text)
async function sendMessage(user, conversationId, body = {}) {
    const text = typeof body.text === "string" ? body.text.trim() : "";

    if (!text) {
        throw badRequest("The message is empty.");
    }

    if (text.length > MAX_MESSAGE) {
        throw badRequest(`A message can be at most ${MAX_MESSAGE} characters.`);
    }

    const conversation = await findMyConversation(user, conversationId);

    if (conversation.status !== "open") {
        throw badRequest(conversation.status === "blocked" ? "This chat was closed by a block." : "This chat is closed.");
    }

    const masked = maskingManager.maskText(text);
    const saved = await chatModel.insertMessage(conversationId, user.id, masked, masked !== text);

    await notificationManager.notify(otherOf(conversation, user.id), {
        title: "New message",
        message: `The ${roleIn(conversation, user.id)} sent you a message about "${conversation.item_name || "your item"}".`,
        type: "chat_message",
        reportId: conversation.report_id
    });

    return { ...saved, masked: masked !== text };
}

// FR 7.4: the chat closes with the case (Claim Service) ...
async function closeForClaim(claimId, client) {
    await chatModel.closeForClaim(claimId, client);
}

// ... and is archived 7 days later (job).
async function archiveClosedChats() {
    return chatModel.archiveClosed(ARCHIVE_AFTER_DAYS);
}

module.exports = {
    openChat,
    myChats,
    readChat,
    sendMessage,
    closeForClaim,
    archiveClosedChats,
    findMyConversation,
    otherOf
};
