// Dispute Model: competing claims on one item (FR 17).
const { pool } = require("../../../shared/database");

// The supervisor with the fewest open disputes (FR 17.1).
async function leastBusySupervisor() {
    const result = await pool.query(
        `SELECT u.id FROM users u
         WHERE u.role = 'supervisor' AND u.is_active = TRUE
         ORDER BY (SELECT COUNT(*) FROM disputes d WHERE d.assigned_to = u.id AND d.status = 'open'), u.created_at
         LIMIT 1`
    );

    return result.rows[0]?.id || null;
}

async function findOpenForReport(reportId) {
    const result = await pool.query(
        "SELECT id, assigned_to FROM disputes WHERE report_id = $1 AND status = 'open'",
        [reportId]
    );

    return result.rows[0] || null;
}

async function insertDispute(db, reportId, supervisorId) {
    const result = await db.query(
        `INSERT INTO disputes (report_id, assigned_to) VALUES ($1, $2)
         RETURNING id, report_id, assigned_to, status, evidence_deadline, created_at`,
        [reportId, supervisorId]
    );

    return result.rows[0];
}

// A claim that was already approved loses its handover while the dispute runs.
async function cancelHandovers(db, claimIds) {
    await db.query(
        "UPDATE handovers SET status = 'cancelled' WHERE claim_id = ANY($1::uuid[]) AND status = 'pending'",
        [claimIds]
    );
    await db.query(
        "UPDATE conversations SET status = 'closed', closed_at = now() WHERE claim_id = ANY($1::uuid[]) AND status = 'open'",
        [claimIds]
    );
}

async function markClaimsDisputed(db, claimIds) {
    const result = await db.query(
        `UPDATE claims SET status = 'disputed'
         WHERE id = ANY($1::uuid[]) AND status IN ('pending', 'approved')
         RETURNING id, claimant_id`,
        [claimIds]
    );

    return result.rows;
}

// Claims of the dispute = the disputed claims on its item.
async function claimsOfDispute(disputeId) {
    const result = await pool.query(
        `SELECT k.id, k.claimant_id, k.status, k.created_at, k.risk_score, k.private_answer,
                k.answer_correct, u.full_name AS claimant_name, u.email AS claimant_email, u.faculty
         FROM disputes d
         JOIN claims k ON k.report_id = d.report_id
         JOIN users u ON u.id = k.claimant_id
         WHERE d.id = $1 AND (
               k.status = 'disputed'
               OR (d.status = 'decided' AND k.status IN ('approved', 'completed', 'rejected', 'cancelled')
                   AND k.reviewed_at >= d.created_at))
         ORDER BY k.created_at`,
        [disputeId]
    );

    return result.rows;
}

async function findDispute(disputeId) {
    const result = await pool.query(
        `SELECT d.*, r.item_name, r.category, r.description, r.private_detail AS finder_detail,
                (SELECT image_url FROM report_images i WHERE i.report_id = r.id ORDER BY is_primary DESC LIMIT 1) AS primary_image,
                s.full_name AS assigned_to_name
         FROM disputes d
         JOIN reports r ON r.id = d.report_id
         LEFT JOIN users s ON s.id = d.assigned_to
         WHERE d.id = $1`,
        [disputeId]
    );

    return result.rows[0] || null;
}

async function listDisputes({ status, claimantId }) {
    const result = await pool.query(
        `SELECT d.id, d.status, d.evidence_deadline, d.created_at, d.decided_at, d.assigned_to,
                r.item_name, r.category,
                (SELECT image_url FROM report_images i WHERE i.report_id = r.id ORDER BY is_primary DESC LIMIT 1) AS primary_image,
                s.full_name AS assigned_to_name,
                (SELECT COUNT(*)::int FROM claims k WHERE k.report_id = d.report_id AND k.status = 'disputed') AS claimants,
                (SELECT COUNT(*)::int FROM dispute_evidence e WHERE e.dispute_id = d.id) AS evidence_count
         FROM disputes d
         JOIN reports r ON r.id = d.report_id
         LEFT JOIN users s ON s.id = d.assigned_to
         WHERE ($1::text IS NULL OR d.status = $1)
           AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM claims k WHERE k.report_id = d.report_id AND k.claimant_id = $2))
         ORDER BY d.status = 'open' DESC, d.created_at DESC`,
        [status || null, claimantId || null]
    );

    return result.rows;
}

async function insertEvidence({ disputeId, claimId, userId, fileName, note }) {
    const result = await pool.query(
        `INSERT INTO dispute_evidence (dispute_id, claim_id, uploaded_by, file_url, note)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, note, created_at`,
        [disputeId, claimId, userId, fileName, note]
    );

    return result.rows[0];
}

async function listEvidence(disputeId, uploadedBy) {
    const result = await pool.query(
        `SELECT e.id, e.claim_id, e.note, e.created_at, e.file_url <> '' AS has_file,
                CASE WHEN e.file_url ILIKE '%.pdf' THEN 'pdf' ELSE 'image' END AS kind
         FROM dispute_evidence e
         WHERE e.dispute_id = $1 AND ($2::uuid IS NULL OR e.uploaded_by = $2)
         ORDER BY e.created_at`,
        [disputeId, uploadedBy || null]
    );

    return result.rows;
}

async function findEvidence(evidenceId) {
    const result = await pool.query(
        "SELECT id, dispute_id, uploaded_by, file_url FROM dispute_evidence WHERE id = $1",
        [evidenceId]
    );

    return result.rows[0] || null;
}

async function lockDispute(db, disputeId) {
    const result = await db.query("SELECT * FROM disputes WHERE id = $1 FOR UPDATE", [disputeId]);
    return result.rows[0] || null;
}

async function recordDecision(db, disputeId, winnerClaimId, notes, supervisorId) {
    await db.query(
        `UPDATE disputes SET status = 'decided', winner_claim_id = $2, decision_notes = $3,
                             decided_by = $4, decided_at = now()
         WHERE id = $1`,
        [disputeId, winnerClaimId, notes, supervisorId]
    );
}

// Before the winner is approved, the other claims are put back to "pending"
// (so the Claim Service can approve one and reject the rest).
async function resetClaims(db, reportId) {
    await db.query(
        "UPDATE claims SET status = 'pending' WHERE report_id = $1 AND status IN ('disputed', 'approved')",
        [reportId]
    );
}

module.exports = {
    leastBusySupervisor,
    findOpenForReport,
    insertDispute,
    cancelHandovers,
    markClaimsDisputed,
    claimsOfDispute,
    findDispute,
    listDisputes,
    insertEvidence,
    listEvidence,
    findEvidence,
    lockDispute,
    recordDecision,
    resetClaims
};
