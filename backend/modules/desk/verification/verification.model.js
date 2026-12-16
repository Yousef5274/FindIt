// Verification Model: the officer's queue of claims (FR 15.1).
const { pool } = require("../../../shared/database");

const CLAIM_COLUMNS = `
    k.id, k.status, k.created_at, k.risk_score, k.answer_correct, k.answer_similarity::float AS answer_similarity,
    k.private_answer, k.match_id, k.review_notes, k.reviewed_at,
    r.id AS report_id, r.item_name, r.category, r.color, r.brand, r.description, r.building,
    r.custody, r.private_detail AS finder_detail,
    (SELECT image_url FROM report_images i WHERE i.report_id = r.id ORDER BY is_primary DESC LIMIT 1) AS primary_image,
    (SELECT id FROM report_images i WHERE i.report_id = r.id ORDER BY is_primary DESC LIMIT 1) AS primary_image_id,
    d.label_code, d.shelf_location,
    u.full_name AS claimant_name, u.email AS claimant_email, u.faculty AS claimant_faculty,
    u.created_at AS claimant_since,
    l.private_detail AS owner_detail, l.item_name AS lost_item_name, l.description AS lost_description,
    m.similarity_score::float AS match_score,
    (SELECT COUNT(*)::int FROM claims x WHERE x.claimant_id = k.claimant_id AND x.status = 'rejected') AS claimant_rejected_claims`;

const CLAIM_JOINS = `
    FROM claims k
    JOIN reports r ON r.id = k.report_id
    JOIN users u ON u.id = k.claimant_id
    LEFT JOIN desk_items d ON d.report_id = r.id
    LEFT JOIN ai_matches m ON m.id = k.match_id
    LEFT JOIN reports l ON l.id = m.lost_report_id`;

// FR 15.1: pending claims, oldest first.
async function pendingClaims() {
    const result = await pool.query(
        `SELECT ${CLAIM_COLUMNS} ${CLAIM_JOINS}
         WHERE k.status = 'pending'
         ORDER BY k.created_at ASC`
    );

    return result.rows;
}

async function recentDecisions(limit) {
    const result = await pool.query(
        `SELECT k.id, k.status, k.reviewed_at, k.review_notes, r.item_name, r.category,
                u.full_name AS claimant_name, rv.full_name AS reviewed_by_name
         FROM claims k
         JOIN reports r ON r.id = k.report_id
         JOIN users u ON u.id = k.claimant_id
         LEFT JOIN users rv ON rv.id = k.reviewed_by
         WHERE k.reviewed_at IS NOT NULL
         ORDER BY k.reviewed_at DESC
         LIMIT $1`,
        [limit]
    );

    return result.rows;
}

async function findClaim(claimId) {
    const result = await pool.query(`SELECT ${CLAIM_COLUMNS} ${CLAIM_JOINS} WHERE k.id = $1`, [claimId]);
    return result.rows[0] || null;
}

module.exports = {
    pendingClaims,
    recentDecisions,
    findClaim
};
