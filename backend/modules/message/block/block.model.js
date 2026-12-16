// Block Model: "report" / "block" flags on a chat.
const { query } = require("../../../shared/database");

async function insertFlag(conversationId, reporterId, reportedUserId, action, reason) {
    const result = await query(
        `INSERT INTO conversation_flags (conversation_id, reporter_id, reported_user_id, action, reason)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, action, created_at`,
        [conversationId, reporterId, reportedUserId, action, reason]
    );

    return result.rows[0];
}

async function blockConversation(conversationId, userId) {
    await query(
        `UPDATE conversations SET status = 'blocked', blocked_by = $2, closed_at = now()
         WHERE id = $1 AND status = 'open'`,
        [conversationId, userId]
    );
}

// For supervisors: chats that were reported or blocked.
async function listFlags() {
    const result = await query(
        `SELECT f.id, f.action, f.reason, f.created_at, f.conversation_id,
                rep.full_name AS reporter_name, rep.email AS reporter_email,
                tgt.full_name AS reported_name, tgt.email AS reported_email
         FROM conversation_flags f
         JOIN users rep ON rep.id = f.reporter_id
         JOIN users tgt ON tgt.id = f.reported_user_id
         ORDER BY f.created_at DESC
         LIMIT 100`
    );

    return result.rows;
}

module.exports = {
    insertFlag,
    blockConversation,
    listFlags
};
