// Closure Model: closing a case after the handover (or cancelling it).
const { pool } = require("../../../shared/database");

async function completeHandover(db, handoverId) {
    await db.query(
        "UPDATE handovers SET status = 'completed', completed_at = now() WHERE id = $1",
        [handoverId]
    );
}

async function completeClaim(db, claimId) {
    const result = await db.query(
        "UPDATE claims SET status = 'completed' WHERE id = $1 RETURNING match_id, claimant_id",
        [claimId]
    );

    return result.rows[0];
}

// The found item and the owner's lost report(s) for it become Recovered.
async function markRecovered(db, foundReportId, ownerId) {
    await db.query(
        "UPDATE reports SET status = 'recovered', recovered_at = now() WHERE id = $1",
        [foundReportId]
    );

    await db.query(
        `UPDATE reports SET status = 'recovered', recovered_at = now()
         WHERE user_id = $2 AND report_type = 'lost' AND status IN ('open', 'matched', 'expired')
           AND id IN (SELECT lost_report_id FROM ai_matches WHERE found_report_id = $1 AND status <> 'rejected')`,
        [foundReportId, ownerId]
    );
}

async function releaseDeskItem(db, reportId, ownerId, staffId, idChecked) {
    await db.query(
        `UPDATE desk_items
         SET status = 'released', released_to = $2, released_by = $3, released_at = now(),
             id_checked = $4, updated_at = now()
         WHERE report_id = $1 AND status = 'stored'`,
        [reportId, ownerId, staffId, idChecked]
    );
}

async function cancelOtherClaims(db, reportId, claimId) {
    await db.query(
        `UPDATE claims SET status = 'cancelled', review_notes = 'The item was returned to its verified owner.'
         WHERE report_id = $1 AND id <> $2 AND status IN ('pending', 'disputed')`,
        [reportId, claimId]
    );
}

async function finderInfo(db, reportId) {
    const result = await db.query(
        `SELECT r.user_id, u.role, r.item_name, c.is_high_value
         FROM reports r JOIN users u ON u.id = r.user_id JOIN item_categories c ON c.name = r.category
         WHERE r.id = $1`,
        [reportId]
    );

    return result.rows[0];
}

// FR 13.5
async function expireHandover(db, handoverId) {
    const result = await db.query(
        `UPDATE handovers SET status = 'expired'
         WHERE id = $1 AND status = 'pending' AND expires_at <= now()
         RETURNING id, claim_id, report_id, owner_id, finder_id`,
        [handoverId]
    );

    return result.rows[0] || null;
}

async function cancelClaim(db, claimId) {
    await db.query(
        `UPDATE claims SET status = 'cancelled', review_notes = 'The handover was not completed within 48 hours.'
         WHERE id = $1`,
        [claimId]
    );
}

async function backToPool(db, reportId) {
    const result = await db.query(
        "UPDATE reports SET status = 'open' WHERE id = $1 AND status = 'claimed' RETURNING item_name",
        [reportId]
    );

    return result.rows[0] || null;
}

module.exports = {
    pool,
    completeHandover,
    completeClaim,
    markRecovered,
    releaseDeskItem,
    cancelOtherClaims,
    finderInfo,
    expireHandover,
    cancelClaim,
    backToPool
};
