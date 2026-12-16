// Disposal Model: donation / disposal requests (FR 19.2, 19.3).
const { pool } = require("../../../shared/database");

async function insertRequest(deskItemId, kind) {
    const result = await pool.query(
        `INSERT INTO disposal_requests (desk_item_id, kind)
         VALUES ($1, $2)
         RETURNING id, desk_item_id, kind, status, requested_at`,
        [deskItemId, kind]
    );

    return result.rows[0];
}

async function listRequests(status) {
    const result = await pool.query(
        `SELECT q.id, q.kind, q.status, q.note, q.requested_at, q.decided_at,
                d.id AS desk_item_id, d.label_code, d.shelf_location, d.created_at AS stored_since,
                r.id AS report_id, r.item_name, r.category,
                (SELECT image_url FROM report_images i WHERE i.report_id = r.id ORDER BY is_primary DESC LIMIT 1) AS primary_image,
                u.full_name AS decided_by_name
         FROM disposal_requests q
         JOIN desk_items d ON d.id = q.desk_item_id
         JOIN reports r ON r.id = d.report_id
         LEFT JOIN users u ON u.id = q.decided_by
         WHERE ($1::text IS NULL OR q.status = $1)
         ORDER BY q.requested_at`,
        [status || null]
    );

    return result.rows;
}

async function findRequest(requestId, db = pool) {
    const result = await db.query(
        `SELECT q.*, d.report_id FROM disposal_requests q
         JOIN desk_items d ON d.id = q.desk_item_id
         WHERE q.id = $1
         FOR UPDATE OF q`,
        [requestId]
    );

    return result.rows[0] || null;
}

async function decide(client, requestId, status, supervisorId, note) {
    await client.query(
        `UPDATE disposal_requests SET status = $2, decided_by = $3, decided_at = now(), note = $4
         WHERE id = $1`,
        [requestId, status, supervisorId, note]
    );
}

async function completeItem(client, request) {
    await client.query(
        "UPDATE desk_items SET status = $2, updated_at = now() WHERE id = $1 AND status = 'stored'",
        [request.desk_item_id, request.kind === "donate" ? "donated" : "disposed"]
    );
    await client.query(
        `UPDATE reports SET status = 'closed', close_reason = $2
         WHERE id = $1 AND status IN ('open', 'matched', 'expired')`,
        [request.report_id, request.kind === "donate" ? "Donated after the retention period" : "Disposed of after the retention period"]
    );
}

module.exports = {
    insertRequest,
    listRequests,
    findRequest,
    decide,
    completeItem
};
