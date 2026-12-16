// Search Model: read-only views of reports.
const { query } = require("../../../shared/database");

// FR 6.2 / 6.3: what any student may see of a found item - no item name,
// brand, colour, description or finder.
const CARD_COLUMNS = `
    r.id, r.report_type, r.category, r.building, r.event_date, r.status, r.created_at,
    (SELECT image_url FROM report_images i
     WHERE i.report_id = r.id
     ORDER BY is_primary DESC, created_at LIMIT 1) AS primary_image`;

// FR 6.1: filter by category, building and date range. Only open found items.
function buildFilter({ category, building, dateFrom, dateTo }) {
    const conditions = [
        "r.is_active = TRUE",
        "r.status = 'open'",
        "r.report_type = 'found'"
    ];
    const values = [];
    const add = (sql, value) => {
        values.push(value);
        conditions.push(sql.replace("?", `$${values.length}`));
    };

    if (category) add("r.category = ?", category);
    if (building) add("r.building = ?", building);
    if (dateFrom) add("r.event_date >= ?", dateFrom);
    if (dateTo) add("r.event_date <= ?", dateTo);

    return { where: conditions.join(" AND "), values };
}

async function searchFound(filter, { limit, offset }) {
    const { where, values } = buildFilter(filter);

    const result = await query(
        `SELECT ${CARD_COLUMNS}
         FROM reports r
         WHERE ${where}
         ORDER BY r.created_at DESC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, limit, offset]
    );

    return result.rows;
}

async function countFound(filter) {
    const { where, values } = buildFilter(filter);

    const result = await query(
        `SELECT COUNT(*)::int AS count FROM reports r WHERE ${where}`,
        values
    );

    return result.rows[0].count;
}

// Everything about one report; the manager decides what the viewer gets.
async function findReport(reportId) {
    const result = await query(
        `SELECT r.id, r.user_id, r.report_type, r.item_name, r.category, r.color, r.brand,
                r.description, r.private_detail, r.location, r.building, r.floor,
                r.latitude, r.longitude, r.event_date, r.event_time_from, r.event_time_to,
                r.custody, r.status, r.close_reason, r.reopen_count, r.expires_at,
                r.recovered_at, r.created_at, r.updated_at
         FROM reports r
         WHERE r.id = $1 AND r.is_active = TRUE`,
        [reportId]
    );

    return result.rows[0] || null;
}

async function listCategories() {
    const result = await query(
        "SELECT name, is_high_value FROM item_categories ORDER BY name = 'Other', name"
    );

    return result.rows;
}

module.exports = {
    searchFound,
    countFound,
    findReport,
    listCategories
};
