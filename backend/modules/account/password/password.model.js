// Password Model: reset codes and the new password (table password_resets, migration 005).
const { query, transaction } = require("../../../shared/database");

async function findAccount(email) {
    const result = await query(
        `SELECT id, email, full_name, display_name, role, is_active, review_locked,
                deletion_requested_at
         FROM users
         WHERE email = $1`,
        [email]
    );

    return result.rows[0] || null;
}

// Seconds since the newest code of this channel was made (null if none).
async function secondsSinceLastCode(userId, channel) {
    const result = await query(
        `SELECT EXTRACT(EPOCH FROM now() - max(created_at))::int AS seconds
         FROM password_resets
         WHERE user_id = $1 AND channel = $2`,
        [userId, channel]
    );

    return result.rows[0].seconds;
}

// A new code replaces the older unused one of the same channel, so an emailed
// code never cancels a code the security desk has just handed out.
async function createCode({ userId, codeHash, channel, issuedBy, minutes }) {
    return transaction(async client => {
        await client.query(
            `UPDATE password_resets SET used_at = now()
             WHERE user_id = $1 AND channel = $2 AND used_at IS NULL`,
            [userId, channel]
        );

        const result = await client.query(
            `INSERT INTO password_resets (user_id, code_hash, channel, issued_by, expires_at)
             VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))
             RETURNING id, expires_at`,
            [userId, codeHash, channel, issuedBy || null, minutes]
        );

        return result.rows[0];
    });
}

// The account's live codes (unused, not expired, tries left): at most one per channel.
async function findLiveCodes(userId, maxAttempts) {
    const result = await query(
        `SELECT id, code_hash, channel, attempts
         FROM password_resets
         WHERE user_id = $1 AND used_at IS NULL
           AND expires_at > now() AND attempts < $2
         ORDER BY created_at DESC`,
        [userId, maxAttempts]
    );

    return result.rows;
}

// A wrong code counts against every live code of the account.
// Returns the highest try count now reached.
async function recordWrongCode(codeIds) {
    const result = await query(
        `UPDATE password_resets SET attempts = attempts + 1
         WHERE id = ANY($1::uuid[])
         RETURNING attempts`,
        [codeIds]
    );

    return Math.max(0, ...result.rows.map(row => row.attempts));
}

// Sets the new password, uses up the code, clears any sign-in lock and
// ends every session (all old tokens stop working), all in one step.
async function resetPassword({ userId, codeId, passwordHash }) {
    return transaction(async client => {
        const used = await client.query(
            `UPDATE password_resets SET used_at = now()
             WHERE id = $1 AND used_at IS NULL AND expires_at > now()
             RETURNING id`,
            [codeId]
        );

        if (!used.rows.length) {
            return false; // used or expired a moment ago
        }

        // the other channel's code (if any) is no longer needed
        await client.query(
            `UPDATE password_resets SET used_at = now()
             WHERE user_id = $1 AND used_at IS NULL`,
            [userId]
        );

        await client.query(
            `UPDATE users
             SET password_hash = $2,
                 failed_login_count = 0,
                 locked_until = NULL,
                 session_version = session_version + 1
             WHERE id = $1`,
            [userId, passwordHash]
        );

        return true;
    });
}

module.exports = {
    findAccount,
    secondsSinceLastCode,
    createCode,
    findLiveCodes,
    recordWrongCode,
    resetPassword
};
