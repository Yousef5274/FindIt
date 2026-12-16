// Handover Model: the handovers table, shared by the Handover Plan, Token and
// Closure components of the Claim Service. `db` is the pool or a transaction client.
const { pool } = require("../../shared/database");

const COLUMNS = `
    h.id, h.report_id, h.claim_id, h.owner_id, h.finder_id, h.method, h.meeting_point,
    h.owner_secret, h.finder_secret, h.owner_scanned_at, h.finder_scanned_at, h.id_checked,
    h.status, h.scheduled_at, h.expires_at, h.completed_at, h.verified_by, h.created_at,
    r.item_name, r.category, r.custody, c.is_high_value,
    (SELECT label_code FROM desk_items d WHERE d.report_id = h.report_id) AS label_code,
    (SELECT shelf_location FROM desk_items d WHERE d.report_id = h.report_id) AS shelf_location`;

// One handover per claim: a claim approved again after a dispute gets a fresh one.
async function insertHandover(db, h) {
    const result = await db.query(
        `INSERT INTO handovers (report_id, claim_id, owner_id, finder_id, method, meeting_point, owner_secret, finder_secret)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (claim_id) DO UPDATE
         SET method = EXCLUDED.method, meeting_point = EXCLUDED.meeting_point,
             owner_secret = EXCLUDED.owner_secret, finder_secret = EXCLUDED.finder_secret,
             owner_scanned_at = NULL, finder_scanned_at = NULL, id_checked = FALSE,
             status = 'pending', scheduled_at = NULL, completed_at = NULL, verified_by = NULL,
             created_at = now(), expires_at = now() + interval '48 hours'
         RETURNING id, method, meeting_point, finder_id, status, expires_at`,
        [h.reportId, h.claimId, h.ownerId, h.finderId, h.method, h.meetingPoint, h.ownerSecret, h.finderSecret]
    );

    return result.rows[0];
}

async function findHandover(handoverId, db = pool, { lock = false } = {}) {
    const result = await db.query(
        `SELECT ${COLUMNS}
         FROM handovers h
         JOIN reports r ON r.id = h.report_id
         JOIN item_categories c ON c.name = r.category
         WHERE h.id = $1
         ${lock ? "FOR UPDATE OF h" : ""}`,
        [handoverId]
    );

    return result.rows[0] || null;
}

async function listForUser(userId) {
    const result = await pool.query(
        `SELECT h.id, h.claim_id, h.method, h.meeting_point, h.status, h.expires_at, h.completed_at,
                h.owner_scanned_at IS NOT NULL AS owner_scanned, h.finder_scanned_at IS NOT NULL AS finder_scanned,
                CASE WHEN h.owner_id = $1 THEN 'owner' ELSE 'finder' END AS my_role,
                r.item_name, r.category,
                (SELECT image_url FROM report_images i WHERE i.report_id = r.id ORDER BY is_primary DESC LIMIT 1) AS primary_image,
                (SELECT id FROM conversations v WHERE v.claim_id = h.claim_id) AS chat_id
         FROM handovers h JOIN reports r ON r.id = h.report_id
         WHERE h.owner_id = $1 OR h.finder_id = $1
         ORDER BY (h.status = 'pending') DESC, h.created_at DESC`,
        [userId]
    );

    return result.rows;
}

// For officers: handovers that need the desk (desk items, safe zones).
async function listForDesk() {
    const result = await pool.query(
        `SELECT h.id, h.claim_id, h.method, h.meeting_point, h.status, h.expires_at, h.created_at,
                h.owner_scanned_at IS NOT NULL AS owner_scanned, h.finder_scanned_at IS NOT NULL AS finder_scanned,
                h.finder_id IS NOT NULL AS finder_involved,
                r.item_name, r.category, o.full_name AS owner_name,
                d.label_code, d.shelf_location
         FROM handovers h
         JOIN reports r ON r.id = h.report_id
         JOIN users o ON o.id = h.owner_id
         LEFT JOIN desk_items d ON d.report_id = h.report_id
         WHERE h.status = 'pending' AND h.method IN ('desk', 'safe_zone')
         ORDER BY h.expires_at`
    );

    return result.rows;
}

async function setMethod(handoverId, method, meetingPoint, scheduledAt) {
    const result = await pool.query(
        `UPDATE handovers SET method = $2, meeting_point = $3, scheduled_at = $4
         WHERE id = $1 AND status = 'pending'
         RETURNING id, method, meeting_point, scheduled_at, expires_at`,
        [handoverId, method, meetingPoint, scheduledAt]
    );

    return result.rows[0] || null;
}

async function markScanned(db, handoverId, party, staffId, idChecked) {
    const column = party === "owner" ? "owner_scanned_at" : "finder_scanned_at";

    const result = await db.query(
        `UPDATE handovers
         SET ${column} = COALESCE(${column}, now()),
             verified_by = COALESCE($2, verified_by),
             id_checked = id_checked OR $3
         WHERE id = $1
         RETURNING owner_scanned_at, finder_scanned_at, finder_id, id_checked`,
        [handoverId, staffId, idChecked]
    );

    return result.rows[0];
}

async function expiredPending() {
    const result = await pool.query(
        "SELECT id FROM handovers WHERE status = 'pending' AND expires_at <= now()"
    );

    return result.rows.map(row => row.id);
}

module.exports = {
    insertHandover,
    findHandover,
    listForUser,
    listForDesk,
    setMethod,
    markScanned,
    expiredPending
};
