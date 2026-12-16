// Notification Model: the notifications table and the user's alert preferences.
const { pool } = require("../../../shared/database");

async function findRecipient(userId, db = pool) {
    const result = await db.query(
        "SELECT id, alert_mode, daily_digest, is_active FROM users WHERE id = $1",
        [userId]
    );

    return result.rows[0] || null;
}

async function usersWithRole(role) {
    const result = await pool.query(
        "SELECT id FROM users WHERE role = $1 AND is_active = TRUE",
        [role]
    );

    return result.rows.map(row => row.id);
}

async function insertNotification(n, db = pool) {
    const result = await db.query(
        `INSERT INTO notifications (user_id, title, message, notification_type, channel, related_report_id, sent_at)
         VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7 THEN now() ELSE NULL END)
         RETURNING id, channel, sent_at, created_at`,
        [n.userId, n.title, n.message, n.type || "general", n.channel, n.reportId || null, n.sendNow]
    );

    return result.rows[0];
}

async function listForUser(userId, { unreadOnly, limit }) {
    const result = await pool.query(
        `SELECT id, title, message, notification_type, related_report_id, is_read, created_at
         FROM notifications
         WHERE user_id = $1 AND ($2::boolean IS NOT TRUE OR is_read = FALSE)
         ORDER BY created_at DESC
         LIMIT $3`,
        [userId, unreadOnly, limit]
    );

    return result.rows;
}

async function countUnread(userId) {
    const result = await pool.query(
        "SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND is_read = FALSE",
        [userId]
    );

    return result.rows[0].count;
}

async function markRead(userId, notificationId) {
    const result = await pool.query(
        `UPDATE notifications SET is_read = TRUE, read_at = now()
         WHERE id = $1 AND user_id = $2
         RETURNING id`,
        [notificationId, userId]
    );

    return result.rowCount > 0;
}

async function markAllRead(userId) {
    const result = await pool.query(
        "UPDATE notifications SET is_read = TRUE, read_at = now() WHERE user_id = $1 AND is_read = FALSE",
        [userId]
    );

    return result.rowCount;
}

async function setAlertMode(userId, mode, digest) {
    const result = await pool.query(
        `UPDATE users SET alert_mode = $2, daily_digest = COALESCE($3, daily_digest)
         WHERE id = $1
         RETURNING alert_mode, daily_digest`,
        [userId, mode, digest]
    );

    return result.rows[0];
}

// FR 8.3 daily digest: notifications held back, grouped by user.
async function heldForDigest() {
    const result = await pool.query(
        `SELECT user_id, json_agg(json_build_object('id', id, 'title', title) ORDER BY created_at) AS items
         FROM notifications
         WHERE sent_at IS NULL
         GROUP BY user_id`
    );

    return result.rows;
}

async function markSent(ids) {
    await pool.query("UPDATE notifications SET sent_at = now() WHERE id = ANY($1::uuid[])", [ids]);
}

module.exports = {
    findRecipient,
    usersWithRole,
    insertNotification,
    listForUser,
    countUnread,
    markRead,
    markAllRead,
    setAlertMode,
    heldForDigest,
    markSent
};
