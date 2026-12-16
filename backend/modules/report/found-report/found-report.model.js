// Found Report Model: inserts found reports and their custody.
// `db` is either the shared pool or a transaction client.
const { pool } = require("../../../shared/database");

const OWNER_COLUMNS = `
    id, user_id, report_type, item_name, category, color, brand, description,
    location, building, floor, latitude, longitude, event_date,
    event_time_from, event_time_to, custody, status, expires_at, created_at`;

async function insertFoundReport(finderId, form, custody, encryptedHiddenDetail, db = pool) {
    const result = await db.query(
        `INSERT INTO reports (
            user_id, report_type, item_name, category, color, brand, description,
            location, building, floor, latitude, longitude,
            event_date, event_time_from, event_time_to, custody, private_detail
         )
         VALUES ($1, 'found', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         RETURNING ${OWNER_COLUMNS}, (private_detail IS NOT NULL) AS has_hidden_detail`,
        [
            finderId, form.itemName, form.category, form.color, form.brand,
            form.description, form.location, form.building, form.floor,
            form.latitude, form.longitude, form.eventDate, form.timeFrom,
            form.timeTo, custody, encryptedHiddenDetail
        ]
    );

    return result.rows[0];
}

async function findReport(reportId) {
    const result = await pool.query(
        "SELECT id, user_id, report_type, status, custody FROM reports WHERE id = $1 AND is_active = TRUE",
        [reportId]
    );

    return result.rows[0] || null;
}

async function updateCustody(reportId, custody) {
    const result = await pool.query(
        `UPDATE reports SET custody = $2 WHERE id = $1
         RETURNING id, custody, status`,
        [reportId, custody]
    );

    return result.rows[0];
}

module.exports = {
    insertFoundReport,
    findReport,
    updateCustody
};
