// Notification Manager - implements INotify (FR 8.1 - 8.4).
// Every notification is stored in-app. It is also delivered on the user's
// chosen channel (FR 8.3): push (email if push fails), email, or - in daily
// digest mode - held and sent once a day. Urgent alerts (a strong match,
// FR 8.1) skip the digest and go out at once.
const notificationModel = require("./notification.model");
const gateways = require("../../../shared/gateways");
const { badRequest, notFound } = require("../../../shared/errors");

const ALERT_MODES = ["push", "in_app", "email"];

async function deliver(recipient, n) {
    if (recipient.alert_mode === "push") {
        const pushed = await gateways.sendPush(recipient, n);
        if (!pushed) await gateways.sendEmail(recipient, n.title, n.message); // fallback
    } else if (recipient.alert_mode === "email") {
        await gateways.sendEmail(recipient, n.title, n.message);
    }
}

// INotify.notify(userId, message)
// message = { title, message, type?, reportId?, urgent? }
// Pass a transaction client to store it inside that transaction.
async function notify(userId, { title, message, type, reportId, urgent = false }, client) {
    if (!userId || !title || !message) {
        throw badRequest("A notification needs a user, a title and a message.");
    }

    const recipient = await notificationModel.findRecipient(userId, client);

    if (!recipient || !recipient.is_active) {
        return null;
    }

    const holdForDigest = recipient.daily_digest && !urgent;
    const saved = await notificationModel.insertNotification({
        userId, title, message, type, reportId,
        channel: recipient.alert_mode,
        sendNow: !holdForDigest
    }, client);

    if (!holdForDigest) {
        // delivery problems never undo the action that caused the notification
        deliver(recipient, { title, message }).catch(error => console.error("Notification delivery failed:", error.message));
    }

    return saved;
}

// Notifies every user with a role (e.g. all supervisors).
async function notifyRole(role, message) {
    const ids = await notificationModel.usersWithRole(role);

    for (const id of ids) {
        await notify(id, message);
    }

    return ids.length;
}

// INotify.setAlertMode(userId, mode) - FR 8.3
async function setAlertMode(userId, { alertMode, dailyDigest } = {}) {
    if (!ALERT_MODES.includes(alertMode)) {
        throw badRequest("Alert mode must be push, in_app or email.");
    }

    if (dailyDigest !== undefined && typeof dailyDigest !== "boolean") {
        throw badRequest("dailyDigest must be true or false.");
    }

    return notificationModel.setAlertMode(userId, alertMode, dailyDigest ?? null);
}

async function myNotifications(userId, { unread } = {}) {
    const [notifications, unreadCount] = await Promise.all([
        notificationModel.listForUser(userId, { unreadOnly: unread === "true" || unread === true, limit: 50 }),
        notificationModel.countUnread(userId)
    ]);

    return { notifications, unread: unreadCount };
}

async function markRead(userId, notificationId) {
    if (!(await notificationModel.markRead(userId, notificationId))) {
        throw notFound("Notification not found.");
    }
}

async function markAllRead(userId) {
    return notificationModel.markAllRead(userId);
}

// FR 8.3: once a day, one email per user with everything held back.
async function sendDailyDigest() {
    const groups = await notificationModel.heldForDigest();

    for (const group of groups) {
        const lines = group.items.map(item => `- ${item.title}`).join("\n");
        await gateways.sendEmail({ id: group.user_id }, `FindIt daily digest (${group.items.length})`, lines);
        await notificationModel.markSent(group.items.map(item => item.id));
    }

    return groups.length;
}

module.exports = {
    ALERT_MODES,
    notify,
    notifyRole,
    setAlertMode,
    myNotifications,
    markRead,
    markAllRead,
    sendDailyDigest
};
