// Roles Model: user accounts as security supervisors manage them.
const { query } = require("../../../shared/database");

async function listUsers({ search, role, locked, limit, offset }) {
    const result = await query(
        `SELECT id, full_name, email, faculty, role, is_active, review_locked,
                locked_until > now() AS login_locked, created_at, last_active_at,
                COUNT(*) OVER()::int AS total
         FROM users
         WHERE is_active = TRUE
           AND ($1::text IS NULL OR full_name ILIKE '%' || $1 || '%' OR email ILIKE '%' || $1 || '%')
           AND ($2::text IS NULL OR role = $2)
           AND ($3::boolean IS NULL OR review_locked = $3)
         ORDER BY (role <> 'student') DESC, review_locked DESC, full_name
         LIMIT $4 OFFSET $5`,
        [search || null, role || null, locked ?? null, limit, offset]
    );

    return result.rows;
}

async function findUser(userId) {
    const result = await query(
        "SELECT id, full_name, email, role, is_active, review_locked FROM users WHERE id = $1",
        [userId]
    );

    return result.rows[0] || null;
}

async function countSupervisors() {
    const result = await query(
        "SELECT COUNT(*)::int AS count FROM users WHERE role = 'supervisor' AND is_active = TRUE"
    );

    return result.rows[0].count;
}

// A role change ends the user's sessions, so the new role applies at their next sign-in.
async function setRole(userId, role) {
    const result = await query(
        `UPDATE users SET role = $2, session_version = session_version + 1
         WHERE id = $1
         RETURNING id, full_name, email, role`,
        [userId, role]
    );

    return result.rows[0];
}

async function setReviewLock(userId, locked) {
    const result = await query(
        `UPDATE users SET review_locked = $2,
                          session_version = session_version + CASE WHEN $2 THEN 1 ELSE 0 END
         WHERE id = $1
         RETURNING id, full_name, email, review_locked`,
        [userId, locked]
    );

    return result.rows[0];
}

module.exports = {
    listUsers,
    findUser,
    countSupervisors,
    setRole,
    setReviewLock
};
