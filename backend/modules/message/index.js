// =====================================================================
// SS6 Message Service - Ali Adel Ali
// Provides IMessage = IChat + IBlock + INotify (port IStudentPortal)
// Requires IPushGW, IEmailGW (shared/gateways.js)
// Components: Masking Manager, Chat Manager, Block Manager, Notification Manager
// =====================================================================
const express = require("express");
const { authenticate } = require("../account/session/session.middleware");
const { requireRole } = require("../governance/roles/roles.middleware");
const controller = require("./message.controller");
const chatManager = require("./chat/chat.manager");
const notificationManager = require("./notification/notification.manager");

const router = express.Router();

router.get("/chats", authenticate, controller.myChats);
router.get("/chats/flags", authenticate, requireRole("supervisor"), controller.flagged);
router.get("/chats/:id", authenticate, controller.readChat);
router.post("/chats/:id/messages", authenticate, controller.send);
router.post("/chats/:id/report", authenticate, controller.report);
router.post("/chats/:id/block", authenticate, controller.block);

router.get("/notifications", authenticate, controller.notifications);
router.patch("/notifications/read-all", authenticate, controller.readAll);
router.patch("/notifications/preferences", authenticate, controller.preferences);
router.patch("/notifications/:id/read", authenticate, controller.readNotification);

module.exports = {
    name: "Message Service",
    router,

    jobs: [
        { name: "archive chats 7 days after the case closed (FR 7.4)", everyMinutes: 60, run: () => chatManager.archiveClosedChats() },
        { name: "daily notification digest (FR 8.3)", everyMinutes: 24 * 60, run: () => notificationManager.sendDailyDigest() }
    ],

    masking: require("./masking/masking.manager"),
    chat: chatManager,
    block: require("./block/block.manager"),
    notification: notificationManager
};
