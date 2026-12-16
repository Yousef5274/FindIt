// Ownership Model: claims on found items.
// `db` is the shared pool or a transaction client.
const { pool } = require("../../../shared/database");

const PRIMARY_IMAGE = `(SELECT image_url FROM report_images i WHERE i.report_id = r.id ORDER BY is_primary DESC, created_at LIMIT 1)`;

// A found item that can still be claimed.
async function findClaimableReport(reportId, db = pool) {
    const result = await db.query(
        `SELECT r.id, r.user_id, r.report_type, r.item_name, r.category, r.status, r.custody,
                r.private_detail, r.is_active, c.is_high_value
         FROM reports r JOIN item_categories c ON c.name = r.category
         WHERE r.id = $1`,
        [reportId]
    );

    return result.rows[0] || null;
}

async function findClaimByUser(reportId, userId) {
    const result = await pool.query(
        "SELECT id, status FROM claims WHERE report_id = $1 AND claimant_id = $2",
        [reportId, userId]
    );

    return result.rows[0] || null;
}

// The claimant's own match with this found item (confirmed first, then suggested).
async function findUserMatch(userId, foundReportId, matchId) {
    const result = await pool.query(
        `SELECT m.id, m.lost_report_id, m.status
         FROM ai_matches m JOIN reports l ON l.id = m.lost_report_id
         WHERE m.found_report_id = $1 AND l.user_id = $2 AND m.status <> 'rejected'
           AND ($3::uuid IS NULL OR m.id = $3)
         ORDER BY (m.status = 'accepted') DESC, m.similarity_score DESC
         LIMIT 1`,
        [foundReportId, userId, matchId || null]
    );

    return result.rows[0] || null;
}

async function accountFacts(userId) {
    const result = await pool.query(
        `SELECT created_at,
                (SELECT COUNT(*)::int FROM claims WHERE claimant_id = $1 AND status = 'pending') AS pending_claims
         FROM users WHERE id = $1`,
        [userId]
    );

    return result.rows[0];
}

async function insertClaim(db, claim) {
    const result = await db.query(
        `INSERT INTO claims (report_id, claimant_id, match_id, private_answer, answer_correct,
                             answer_similarity, risk_score, status, reviewed_at, review_notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::varchar,
                 CASE WHEN $8::varchar = 'rejected' THEN now() END,
                 CASE WHEN $8::varchar = 'rejected' THEN 'The answer did not match the hidden detail (automatic check).' END)
         RETURNING id, report_id, status, answer_correct, risk_score, created_at`,
        [
            claim.reportId, claim.claimantId, claim.matchId, claim.encryptedAnswer, claim.answerCorrect,
            claim.similarity, claim.riskScore, claim.status
        ]
    );

    return result.rows[0];
}

async function lockClaim(db, claimId) {
    const result = await db.query(
        `SELECT k.*, r.user_id AS finder_id, r.item_name, r.category, r.custody, r.status AS report_status,
                c.is_high_value
         FROM claims k
         JOIN reports r ON r.id = k.report_id
         JOIN item_categories c ON c.name = r.category
         WHERE k.id = $1
         FOR UPDATE OF k`,
        [claimId]
    );

    return result.rows[0] || null;
}

async function otherApprovedClaim(db, reportId, claimId) {
    const result = await db.query(
        `SELECT id FROM claims
         WHERE report_id = $1 AND id <> $2 AND status IN ('approved', 'completed')
         LIMIT 1`,
        [reportId, claimId]
    );

    return result.rows[0] || null;
}

async function setDecision(db, claimId, status, reviewerId, note) {
    const result = await db.query(
        `UPDATE claims SET status = $2, reviewed_by = $3, reviewed_at = now(), review_notes = $4
         WHERE id = $1
         RETURNING id, report_id, claimant_id, status, review_notes`,
        [claimId, status, reviewerId, note]
    );

    return result.rows[0];
}

async function setReportStatus(db, reportId, status) {
    await db.query("UPDATE reports SET status = $2 WHERE id = $1", [reportId, status]);
}

async function finderRole(db, userId) {
    const result = await db.query("SELECT role FROM users WHERE id = $1", [userId]);
    return result.rows[0]?.role || null;
}

// Claims that passed the ownership check on one item (FR 12.4).
async function passingClaims(db = pool, reportId) {
    const result = await db.query(
        `SELECT id, claimant_id FROM claims
         WHERE report_id = $1
           AND (status = 'approved' OR (status IN ('pending', 'disputed') AND answer_correct = TRUE))`,
        [reportId]
    );

    return result.rows;
}

// FR 12.3: failed claims on different items. Losing a dispute after passing
// the check is not a failure.
async function failedClaimItems(userId) {
    const result = await pool.query(
        `SELECT COUNT(DISTINCT k.report_id)::int AS count
         FROM claims k
         WHERE k.claimant_id = $1 AND k.status = 'rejected'
           AND NOT EXISTS (
               SELECT 1 FROM disputes d
               WHERE d.report_id = k.report_id AND d.status = 'decided' AND d.winner_claim_id <> k.id
           )`,
        [userId]
    );

    return result.rows[0].count;
}

async function isReviewLocked(userId) {
    const result = await pool.query("SELECT review_locked FROM users WHERE id = $1", [userId]);
    return result.rows[0]?.review_locked === true;
}

// The claimant's claims, with what they may see of the item:
// before approval only the card, afterwards the full description (FR 12.1).
async function claimsOf(userId) {
    const result = await pool.query(
        `SELECT k.id, k.status, k.created_at, k.reviewed_at,
                CASE WHEN k.status IN ('rejected', 'cancelled') THEN k.review_notes END AS review_notes,
                r.id AS report_id, r.category, r.building, r.event_date, ${PRIMARY_IMAGE} AS primary_image,
                CASE WHEN k.status IN ('approved', 'completed') THEN r.item_name END AS item_name,
                CASE WHEN k.status IN ('approved', 'completed') THEN r.description END AS description,
                CASE WHEN k.status IN ('approved', 'completed') THEN r.location END AS location,
                CASE WHEN k.status IN ('approved', 'completed') THEN r.custody END AS custody,
                h.id AS handover_id, h.status AS handover_status, h.method AS handover_method,
                h.meeting_point, h.expires_at AS handover_expires_at,
                v.id AS chat_id, v.status AS chat_status,
                d.id AS dispute_id, d.status AS dispute_status, d.evidence_deadline
         FROM claims k
         JOIN reports r ON r.id = k.report_id
         LEFT JOIN handovers h ON h.claim_id = k.id
         LEFT JOIN conversations v ON v.claim_id = k.id
         LEFT JOIN disputes d ON d.report_id = k.report_id AND k.status = 'disputed' AND d.status = 'open'
         WHERE k.claimant_id = $1
         ORDER BY k.created_at DESC`,
        [userId]
    );

    return result.rows;
}

module.exports = {
    findClaimableReport,
    findClaimByUser,
    findUserMatch,
    accountFacts,
    insertClaim,
    lockClaim,
    otherApprovedClaim,
    setDecision,
    setReportStatus,
    finderRole,
    passingClaims,
    failedClaimItems,
    isReviewLocked,
    claimsOf
};
