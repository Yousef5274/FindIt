// Session Model: sign-in attempts, lockout and activity of an account.
const { query } = require("../../../shared/database");

async function findSessionUser(userId) {
    const result = await query(
        `SELECT id, full_name, email, role, is_active, is_verified,
                review_locked, last_active_at, session_version
         FROM users
         WHERE id = $1`,
        [userId]
    );

    return result.rows[0] || null;
}

// Records activity at most once a minute (FR 1.5 needs the last activity time).
async function touch(userId) {
    await query(
        `UPDATE users SET last_active_at = now()
         WHERE id = $1
           AND (last_active_at IS NULL OR last_active_at < now() - interval '1 minute')`,
        [userId]
    );
}

// One more failed sign-in. On the `maxFailures`-th failure in a row the account
// is locked for `lockMinutes` and the counter starts again (FR 1.4).
async function recordFailure(email, maxFailures, lockMinutes) {
    const result = await query(
        `UPDATE users
         SET failed_login_count = CASE WHEN failed_login_count + 1 >= $2 THEN 0
                                       ELSE failed_login_count + 1 END,
             locked_until = CASE WHEN failed_login_count + 1 >= $2
                                 THEN now() + make_interval(mins => $3)
                                 ELSE locked_until END
         WHERE email = $1
         RETURNING id, locked_until, locked_until > now() AS locked`,
        [email, maxFailures, lockMinutes]
    );

    return result.rows[0] || null;
}

// Successful sign-in: clear failures and start the activity clock.
// Returns the session version the new token is tied to.
async function startActivity(userId) {
    const result = await query(
        `UPDATE users
         SET failed_login_count = 0, locked_until = NULL, last_active_at = now()
         WHERE id = $1
         RETURNING session_version`,
        [userId]
    );

    return result.rows[0].session_version;
}

// Ends every session of the account: tokens with an older version stop working.
async function revokeSessions(userId) {
    await query(
        "UPDATE users SET session_version = session_version + 1 WHERE id = $1",
        [userId]
    );
}

module.exports = {
    findSessionUser,
    touch,
    recordFailure,
    startActivity,
    revokeSessions
};
