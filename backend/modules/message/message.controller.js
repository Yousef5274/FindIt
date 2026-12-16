// Message Controller: HTTP endpoints for IChat, IBlock and INotify.
const chatManager = require("./chat/chat.manager");
const blockManager = require("./block/block.manager");
const notificationManager = require("./notification/notification.manager");

// ---- chats ----
async function myChats(req, res) {
    const chats = await chatManager.myChats(req.user);
    res.status(200).json({ success: true, count: chats.length, chats });
}

async function readChat(req, res) {
    res.status(200).json({ success: true, chat: await chatManager.readChat(req.user, req.params.id) });
}

async function send(req, res) {
    const message = await chatManager.sendMessage(req.user, req.params.id, req.body);

    res.status(201).json({
        success: true,
        message: message.masked ? "Sent. Contact details were hidden to keep you both safe." : "Sent.",
        data: message
    });
}

async function report(req, res) {
    await blockManager.reportUser(req.user, req.params.id, req.body);
    res.status(201).json({ success: true, message: "Thank you. A security supervisor will review this chat." });
}

async function block(req, res) {
    await blockManager.blockUser(req.user, req.params.id, req.body);
    res.status(200).json({ success: true, message: "The chat is closed for both of you." });
}

async function flagged(req, res) {
    const flags = await blockManager.flaggedChats();
    res.status(200).json({ success: true, count: flags.length, flags });
}

// ---- notifications ----
async function notifications(req, res) {
    res.status(200).json({ success: true, ...(await notificationManager.myNotifications(req.user.id, req.query)) });
}

async function readNotification(req, res) {
    await notificationManager.markRead(req.user.id, req.params.id);
    res.status(200).json({ success: true });
}

async function readAll(req, res) {
    const count = await notificationManager.markAllRead(req.user.id);
    res.status(200).json({ success: true, count });
}

async function preferences(req, res) {
    const result = await notificationManager.setAlertMode(req.user.id, req.body);
    res.status(200).json({ success: true, message: "Alert preferences saved.", preferences: result });
}

module.exports = {
    myChats,
    readChat,
    send,
    report,
    block,
    flagged,
    notifications,
    readNotification,
    readAll,
    preferences
};
