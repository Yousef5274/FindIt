// Audit Model: the append-only audit_logs table (the database refuses edits and deletes).
const { query } = require("../../../shared/database");
const requestContext = require("../../../shared/request-context");

async function insertEntry(entry, client) {
    const run = client ? client.query.bind(client) : query;

    const result = await run(
        `INSERT INTO audit_logs (
            actor_id, action, entity_type, entity_id, details,
            before_value, after_value, ip_address
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, created_at`,
        [
            entry.actorId || null,
            entry.action,
            entry.entityType,
            entry.entityId || null,
            entry.details || {},
            entry.before ?? null,
            entry.after ?? null,
            entry.ipAddress || requestContext.current().ip || null
        ]
    );

    return result.rows[0];
}

// filter = { actorId?, action?, dateFrom?, dateTo?, limit, offset }
async function searchEntries(filter) {
    const conditions = [];
    const values = [];
    const add = (sql, value) => {
        values.push(value);
        conditions.push(sql.replace("?", `$${values.length}`));
    };

    if (filter.actorId) add("a.actor_id = ?", filter.actorId);
    if (filter.action) add("a.action ILIKE ?", `${filter.action}%`);
    if (filter.dateFrom) add("a.created_at >= ?::date", filter.dateFrom);
    if (filter.dateTo) add("a.created_at < ?::date + 1", filter.dateTo);

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await query(
        `SELECT a.id, a.action, a.entity_type, a.entity_id, a.details,
                a.before_value, a.after_value, a.ip_address, a.created_at,
                a.actor_id, u.full_name AS actor_name, u.role AS actor_role
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.actor_id
         ${where}
         ORDER BY a.created_at DESC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, filter.limit, filter.offset]
    );

    return result.rows;
}

module.exports = {
    insertEntry,
    searchEntries
};
