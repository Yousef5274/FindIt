// Login Model: the account rows needed to register, sign in and reset a forgotten password.
const { query } = require("../../../shared/database");

async function findByEmail(email) {
    const result = await query(
        `SELECT id, full_name, display_name, email, password_hash, faculty,
                role, points, is_active, is_verified, review_locked,
                locked_until, locked_until > now() AS is_locked
         FROM users
         WHERE email = $1`,
        [email]
    );

    return result.rows[0] || null;
}

async function emailExists(email) {
    const result = await query(
        "SELECT 1 FROM users WHERE email = $1",
        [email]
    );

    return result.rows.length > 0;
}

async function studentIdExists(studentId) {
    const result = await query(
        "SELECT 1 FROM users WHERE student_id = $1",
        [studentId]
    );

    return result.rows.length > 0;
}

async function createUser({ fullName, displayName, email, passwordHash, studentId, phone, faculty }) {
    const result = await query(
        `INSERT INTO users (full_name, display_name, email, password_hash, student_id, phone, faculty)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, full_name, display_name, email, student_id, faculty, role, points, created_at`,
        [fullName, displayName, email, passwordHash, studentId, phone || null, faculty || null]
    );

    return result.rows[0];
}

// "Forgot password": the account and its reset lock.
async function findForReset(email) {
    const result = await query(
        `SELECT id, role, student_id, is_active, review_locked, deletion_requested_at,
                reset_locked_until, reset_locked_until > now() AS reset_locked
         FROM users
         WHERE email = $1`,
        [email]
    );

    return result.rows[0] || null;
}

// One more wrong student ID. On the `maxFailures`-th in a row the reset is
// locked for `lockMinutes` and the counter starts again.
async function recordResetFailure(userId, maxFailures, lockMinutes) {
    const result = await query(
        `UPDATE users
         SET reset_failed_count = CASE WHEN reset_failed_count + 1 >= $2 THEN 0
                                       ELSE reset_failed_count + 1 END,
             reset_locked_until = CASE WHEN reset_failed_count + 1 >= $2
                                       THEN now() + make_interval(mins => $3)
                                       ELSE reset_locked_until END
         WHERE id = $1
         RETURNING reset_failed_count, reset_locked_until > now() AS locked`,
        [userId, maxFailures, lockMinutes]
    );

    return result.rows[0];
}

// New password; clears both locks and ends every session (old tokens stop working).
async function resetPassword(userId, passwordHash) {
    await query(
        `UPDATE users
         SET password_hash = $2,
             failed_login_count = 0, locked_until = NULL,
             reset_failed_count = 0, reset_locked_until = NULL,
             session_version = session_version + 1
         WHERE id = $1`,
        [userId, passwordHash]
    );
}

module.exports = {
    findByEmail,
    emailExists,
    studentIdExists,
    createUser,
    findForReset,
    recordResetFailure,
    resetPassword
};
