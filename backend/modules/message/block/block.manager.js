// Block Manager - implements IBlock (FR 7.3).
// Either party can report the other (supervisors are told) or block them
// (the chat closes for both; the handover can still go through the desk).
const blockModel = require("./block.model");
const chatManager = require("../chat/chat.manager");
const notificationManager = require("../notification/notification.manager");
const governance = require("../../governance");
const { badRequest } = require("../../../shared/errors");

// IBlock.reportUser(threadId, userId, reason)
async function reportUser(user, conversationId, body = {}) {
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";

    if (reason.length < 5 || reason.length > 500) {
        throw badRequest("Please describe the problem (5 to 500 characters).");
    }

    const conversation = await chatManager.findMyConversation(user, conversationId);
    const other = chatManager.otherOf(conversation, user.id);
    const flag = await blockModel.insertFlag(conversationId, user.id, other, "report", reason);

    await governance.audit.logAction({
        actorId: user.id, action: "chat.report_user", entityType: "conversation", entityId: conversationId,
        details: { reason }
    });

    await notificationManager.notifyRole("supervisor", {
        title: "A chat was reported",
        message: "A student reported the other person in a FindIt chat. Review it in the supervisor dashboard.",
        type: "chat_reported"
    });

    return flag;
}

// IBlock.blockUser(threadId, userId)
async function blockUser(user, conversationId, body = {}) {
    const conversation = await chatManager.findMyConversation(user, conversationId);

    if (conversation.status !== "open") {
        throw badRequest("This chat is already closed.");
    }

    const other = chatManager.otherOf(conversation, user.id);
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : null;

    await blockModel.insertFlag(conversationId, user.id, other, "block", reason);
    await blockModel.blockConversation(conversationId, user.id);

    await governance.audit.logAction({
        actorId: user.id, action: "chat.block_user", entityType: "conversation", entityId: conversationId
    });

    await notificationManager.notify(other, {
        title: "Chat closed",
        message: "The other person closed the chat. You can still complete the handover at the security desk.",
        type: "chat_blocked",
        reportId: conversation.report_id
    });

    return { blocked: true };
}

async function flaggedChats() {
    return blockModel.listFlags();
}

module.exports = {
    reportUser,
    blockUser,
    flaggedChats
};
