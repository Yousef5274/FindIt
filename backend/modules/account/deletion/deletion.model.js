// Deletion Model: removes a user's personal data.
const { query } = require("../../../shared/database");

async function findPasswordHash(userId) {
    const result = await query(
        "SELECT password_hash FROM users WHERE id = $1 AND is_active = TRUE",
        [userId]
    );

    return result.rows[0]?.password_hash || null;
}

// Anonymises the account. The row stays so the audit log and the
// recovery statistics keep working, but nothing in it identifies the person.
async function anonymiseUser(client, userId) {
    await client.query(
        `UPDATE users
         SET full_name = 'Deleted user',
             display_name = NULL,
             email = 'deleted-' || id || '@deleted.invalid',
             phone = NULL,
             student_id = NULL,
             avatar_url = NULL,
             faculty = NULL,
             password_hash = '!',
             is_active = FALSE,
             deletion_requested_at = COALESCE(deletion_requested_at, now()),
             session_version = session_version + 1
         WHERE id = $1`,
        [userId]
    );
}

// Hidden details are removed from every report; reports still open are closed.
async function clearReports(client, userId) {
    await client.query(
        "UPDATE reports SET private_detail = NULL WHERE user_id = $1",
        [userId]
    );

    const result = await client.query(
        `UPDATE reports
         SET status = 'closed', close_reason = 'Account deleted', is_active = FALSE
         WHERE user_id = $1 AND status IN ('open', 'expired')
         RETURNING id`,
        [userId]
    );

    return result.rowCount;
}

async function deleteNotifications(client, userId) {
    await client.query("DELETE FROM notifications WHERE user_id = $1", [userId]);
}

module.exports = {
    findPasswordHash,
    anonymiseUser,
    clearReports,
    deleteNotifications
};
