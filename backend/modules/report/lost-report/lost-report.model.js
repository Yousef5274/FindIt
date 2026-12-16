// Lost Report Model: inserts lost reports and their hidden detail.
// `db` is either the shared pool or a transaction client.
const { pool } = require("../../../shared/database");

const OWNER_COLUMNS = `
    id, user_id, report_type, item_name, category, color, brand, description,
    location, building, floor, latitude, longitude, event_date,
    event_time_from, event_time_to, status, expires_at, created_at,
    (private_detail IS NOT NULL) AS has_hidden_detail`;

async function insertLostReport(ownerId, form, encryptedHiddenDetail, db = pool) {
    const result = await db.query(
        `INSERT INTO reports (
            user_id, report_type, item_name, category, color, brand, description,
            private_detail, location, building, floor, latitude, longitude,
            event_date, event_time_from, event_time_to
         )
         VALUES ($1, 'lost', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING ${OWNER_COLUMNS}`,
        [
            ownerId, form.itemName, form.category, form.color, form.brand,
            form.description, encryptedHiddenDetail, form.location, form.building,
            form.floor, form.latitude, form.longitude, form.eventDate,
            form.timeFrom, form.timeTo
        ]
    );

    return result.rows[0];
}

async function findReport(reportId) {
    const result = await pool.query(
        "SELECT id, user_id, report_type, status FROM reports WHERE id = $1 AND is_active = TRUE",
        [reportId]
    );

    return result.rows[0] || null;
}

async function setHiddenDetail(reportId, encryptedHiddenDetail) {
    await pool.query(
        "UPDATE reports SET private_detail = $2 WHERE id = $1",
        [reportId, encryptedHiddenDetail]
    );
}

module.exports = {
    insertLostReport,
    findReport,
    setHiddenDetail
};
