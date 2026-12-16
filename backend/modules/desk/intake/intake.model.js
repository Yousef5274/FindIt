// Intake Model: items stored at the security desk.
const { pool } = require("../../../shared/database");

async function insertDeskItem(db, { reportId, labelCode, shelf, officerId }) {
    const result = await db.query(
        `INSERT INTO desk_items (report_id, label_code, shelf_location, logged_by)
         VALUES ($1, $2, $3, $4)
         RETURNING id, label_code, shelf_location, status, created_at`,
        [reportId, labelCode, shelf, officerId]
    );

    return result.rows[0];
}

const ITEM_COLUMNS = `
    d.id, d.report_id, d.label_code, d.shelf_location, d.status, d.created_at, d.released_at,
    d.id_checked, r.item_name, r.category, r.color, r.brand, r.description, r.building,
    r.event_date, r.status AS report_status,
    (SELECT image_url FROM report_images i WHERE i.report_id = r.id ORDER BY is_primary DESC LIMIT 1) AS primary_image,
    (SELECT id FROM report_images i WHERE i.report_id = r.id ORDER BY is_primary DESC LIMIT 1) AS primary_image_id,
    lb.full_name AS logged_by_name, rel.full_name AS released_to_name,
    EXTRACT(DAY FROM now() - d.created_at)::int AS days_stored,
    (SELECT COUNT(*)::int FROM claims k WHERE k.report_id = r.id AND k.status = 'pending') AS pending_claims`;

async function listItems({ status, search, limit, offset }) {
    const result = await pool.query(
        `SELECT ${ITEM_COLUMNS}, COUNT(*) OVER()::int AS total
         FROM desk_items d
         JOIN reports r ON r.id = d.report_id
         JOIN users lb ON lb.id = d.logged_by
         LEFT JOIN users rel ON rel.id = d.released_to
         WHERE ($1::text IS NULL OR d.status = $1)
           AND ($2::text IS NULL OR d.label_code ILIKE '%' || $2 || '%' OR r.item_name ILIKE '%' || $2 || '%'
                OR d.shelf_location ILIKE '%' || $2 || '%' OR r.category ILIKE '%' || $2 || '%')
         ORDER BY d.created_at DESC
         LIMIT $3 OFFSET $4`,
        [status || null, search || null, limit, offset]
    );

    return result.rows;
}

async function findItem(deskItemId) {
    const result = await pool.query(
        `SELECT ${ITEM_COLUMNS}
         FROM desk_items d
         JOIN reports r ON r.id = d.report_id
         JOIN users lb ON lb.id = d.logged_by
         LEFT JOIN users rel ON rel.id = d.released_to
         WHERE d.id = $1 OR d.label_code = upper($2)`,
        [/^[0-9a-f-]{36}$/i.test(deskItemId) ? deskItemId : null, deskItemId]
    );

    return result.rows[0] || null;
}

async function setShelf(deskItemId, shelf) {
    const result = await pool.query(
        `UPDATE desk_items SET shelf_location = $2, updated_at = now()
         WHERE id = $1 AND status = 'stored'
         RETURNING id, shelf_location`,
        [deskItemId, shelf]
    );

    return result.rows[0] || null;
}

module.exports = {
    insertDeskItem,
    listItems,
    findItem,
    setShelf
};
