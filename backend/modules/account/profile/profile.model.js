// Profile Model: the user's own profile and the public view others get.
const { query } = require("../../../shared/database");

const OWN_COLUMNS = `
    id, full_name, display_name, email, student_id, phone, avatar_url, faculty, role,
    is_verified, points, alert_mode, daily_digest, created_at`;

async function findOwnProfile(userId) {
    const result = await query(
        `SELECT ${OWN_COLUMNS} FROM users WHERE id = $1 AND is_active = TRUE`,
        [userId]
    );

    return result.rows[0] || null;
}

// FR 2.3: other users only ever see the first name and the faculty.
async function findPublicProfile(userId) {
    const result = await query(
        `SELECT id,
                COALESCE(display_name, split_part(full_name, ' ', 1)) AS first_name,
                faculty
         FROM users
         WHERE id = $1 AND is_active = TRUE`,
        [userId]
    );

    return result.rows[0] || null;
}

// changes: any of displayName, faculty, alertMode, dailyDigest, studentId (undefined = keep)
// The student ID is only ever filled in once (never replaced here).
async function updateProfile(userId, changes) {
    const result = await query(
        `UPDATE users
         SET display_name = COALESCE($2, display_name),
             faculty      = COALESCE($3, faculty),
             alert_mode   = COALESCE($4, alert_mode),
             daily_digest = COALESCE($5, daily_digest),
             student_id   = COALESCE(student_id, $6)
         WHERE id = $1 AND is_active = TRUE
         RETURNING ${OWN_COLUMNS}`,
        [
            userId,
            changes.displayName ?? null,
            changes.faculty ?? null,
            changes.alertMode ?? null,
            changes.dailyDigest ?? null,
            changes.studentId ?? null
        ]
    );

    return result.rows[0] || null;
}

async function studentIdTaken(studentId, exceptUserId) {
    const result = await query(
        "SELECT 1 FROM users WHERE student_id = $1 AND id <> $2",
        [studentId, exceptUserId]
    );

    return result.rows.length > 0;
}

module.exports = {
    findOwnProfile,
    findPublicProfile,
    updateProfile,
    studentIdTaken
};
