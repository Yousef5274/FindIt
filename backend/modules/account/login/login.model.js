// Login Model: the account rows needed to register and sign in.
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

async function createUser({ fullName, displayName, email, passwordHash, phone, faculty }) {
    const result = await query(
        `INSERT INTO users (full_name, display_name, email, password_hash, phone, faculty)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, full_name, display_name, email, faculty, role, points, created_at`,
        [fullName, displayName, email, passwordHash, phone || null, faculty || null]
    );

    return result.rows[0];
}

module.exports = {
    findByEmail,
    emailExists,
    createUser
};
