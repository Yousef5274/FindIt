// Chat Model: conversations (one per approved claim) and their messages.
const { pool } = require("../../../shared/database");

async function openConversation({ reportId, claimId, ownerId, finderId }, db = pool) {
    const result = await db.query(
        `INSERT INTO conversations (report_id, claim_id, participant_one, participant_two)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (report_id, participant_one, participant_two) DO UPDATE
         SET claim_id = EXCLUDED.claim_id, status = 'open', closed_at = NULL, archived_at = NULL
         RETURNING id, status`,
        [reportId, claimId, ownerId, finderId]
    );

    return result.rows[0];
}

// The user's chats. The other person is only "Owner" or "Finder" (FR 7.1).
async function listForUser(userId) {
    const result = await pool.query(
        `SELECT c.id, c.status, c.created_at, c.closed_at, c.claim_id,
                CASE WHEN c.participant_one = $1 THEN 'owner' ELSE 'finder' END AS my_role,
                r.item_name, r.category,
                (SELECT message_text FROM messages m WHERE m.conversation_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_message,
                (SELECT created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_message_at,
                (SELECT COUNT(*)::int FROM messages m WHERE m.conversation_id = c.id AND m.sender_id <> $1 AND m.is_read = FALSE) AS unread
         FROM conversations c
         LEFT JOIN reports r ON r.id = c.report_id
         WHERE (c.participant_one = $1 OR c.participant_two = $1) AND c.status <> 'archived'
         ORDER BY COALESCE((SELECT MAX(created_at) FROM messages m WHERE m.conversation_id = c.id), c.created_at) DESC`,
        [userId]
    );

    return result.rows;
}

async function findConversation(conversationId) {
    const result = await pool.query(
        `SELECT c.*, r.item_name
         FROM conversations c LEFT JOIN reports r ON r.id = c.report_id
         WHERE c.id = $1`,
        [conversationId]
    );

    return result.rows[0] || null;
}

async function listMessages(conversationId, userId) {
    const result = await pool.query(
        `SELECT id, message_text AS text, contained_contact, created_at, is_read,
                (sender_id = $2) AS mine
         FROM messages
         WHERE conversation_id = $1
         ORDER BY created_at
         LIMIT 500`,
        [conversationId, userId]
    );

    return result.rows;
}

async function markRead(conversationId, userId) {
    await pool.query(
        `UPDATE messages SET is_read = TRUE, read_at = now()
         WHERE conversation_id = $1 AND sender_id <> $2 AND is_read = FALSE`,
        [conversationId, userId]
    );
}

async function insertMessage(conversationId, senderId, text, containedContact) {
    const result = await pool.query(
        `INSERT INTO messages (conversation_id, sender_id, message_text, contained_contact)
         VALUES ($1, $2, $3, $4)
         RETURNING id, message_text AS text, contained_contact, created_at, TRUE AS mine`,
        [conversationId, senderId, text, containedContact]
    );

    return result.rows[0];
}

// The case is closed: the chat stays readable for 7 days, then it is archived (FR 7.4).
async function closeForClaim(claimId, db = pool) {
    await db.query(
        `UPDATE conversations SET status = 'closed', closed_at = now()
         WHERE claim_id = $1 AND status = 'open'`,
        [claimId]
    );
}

async function archiveClosed(days) {
    const result = await pool.query(
        `UPDATE conversations SET status = 'archived', archived_at = now()
         WHERE status IN ('closed', 'blocked') AND closed_at <= now() - make_interval(days => $1)
         RETURNING id`,
        [days]
    );

    return result.rowCount;
}

module.exports = {
    openConversation,
    listForUser,
    findConversation,
    listMessages,
    markRead,
    insertMessage,
    closeForClaim,
    archiveClosed
};
