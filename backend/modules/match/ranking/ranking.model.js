// Ranking Model: matches of a report, best first.
const { query } = require("../../../shared/database");

const PRIMARY_IMAGE = report => `
    (SELECT image_url FROM report_images i WHERE i.report_id = ${report}.id
     ORDER BY is_primary DESC, created_at LIMIT 1)`;

// For the owner of a lost report: the found items, as limited cards (FR 6.3).
async function matchesForLost(reportId, limit) {
    const result = await query(
        `SELECT m.id, m.similarity_score::float AS score, m.explanation, m.status, m.created_at,
                f.id AS found_report_id, f.category, f.building, f.event_date,
                f.status AS item_status, ${PRIMARY_IMAGE("f")} AS primary_image
         FROM ai_matches m
         JOIN reports f ON f.id = m.found_report_id
         WHERE m.lost_report_id = $1
           AND m.status <> 'rejected'
           AND f.is_active = TRUE AND f.status IN ('open', 'matched')
         ORDER BY m.similarity_score DESC, m.created_at DESC
         LIMIT $2`,
        [reportId, limit]
    );

    return result.rows;
}

// For security staff: the lost reports that match a found / desk item (FR 14.3).
async function matchesForFound(reportId, limit) {
    const result = await query(
        `SELECT m.id, m.similarity_score::float AS score, m.explanation, m.status, m.created_at,
                l.id AS lost_report_id, l.item_name, l.category, l.color, l.brand,
                l.building, l.event_date, l.status AS report_status,
                COALESCE(u.display_name, split_part(u.full_name, ' ', 1)) AS owner_first_name,
                ${PRIMARY_IMAGE("l")} AS primary_image
         FROM ai_matches m
         JOIN reports l ON l.id = m.lost_report_id
         JOIN users u ON u.id = l.user_id
         WHERE m.found_report_id = $1
           AND m.status <> 'rejected'
           AND l.is_active = TRUE AND l.status IN ('open', 'matched')
         ORDER BY m.similarity_score DESC
         LIMIT $2`,
        [reportId, limit]
    );

    return result.rows;
}

async function findMatch(matchId) {
    const result = await query(
        `SELECT m.id, m.lost_report_id, m.found_report_id, m.similarity_score::float AS score,
                m.match_details, m.explanation, m.status, m.notified_at, m.decided_at, m.created_at,
                l.user_id AS owner_id
         FROM ai_matches m
         JOIN reports l ON l.id = m.lost_report_id
         WHERE m.id = $1`,
        [matchId]
    );

    return result.rows[0] || null;
}

async function findReportOwner(reportId) {
    const result = await query(
        "SELECT id, user_id, report_type FROM reports WHERE id = $1 AND is_active = TRUE",
        [reportId]
    );

    return result.rows[0] || null;
}

module.exports = {
    matchesForLost,
    matchesForFound,
    findMatch,
    findReportOwner
};
