// Tracking Model: a user's own reports, their status and expiry.
const { query } = require("../../../shared/database");

const OWNER_COLUMNS = `
    id, user_id, report_type, item_name, category, color, brand, description,
    location, building, floor, latitude, longitude, event_date, event_time_from,
    event_time_to, custody, status, close_reason, reopen_count, expires_at,
    recovered_at, created_at, updated_at,
    (private_detail IS NOT NULL) AS has_hidden_detail`;

async function listByOwner(userId) {
    const result = await query(
        `SELECT ${OWNER_COLUMNS},
                (SELECT image_url FROM report_images i
                 WHERE i.report_id = r.id
                 ORDER BY is_primary DESC, created_at LIMIT 1) AS primary_image,
                (SELECT COUNT(*)::int FROM report_images i WHERE i.report_id = r.id) AS photo_count
         FROM reports r
         WHERE user_id = $1 AND is_active = TRUE
         ORDER BY created_at DESC`,
        [userId]
    );

    return result.rows;
}

async function findActive(reportId) {
    const result = await query(
        `SELECT ${OWNER_COLUMNS} FROM reports WHERE id = $1 AND is_active = TRUE`,
        [reportId]
    );

    return result.rows[0] || null;
}

async function updateOpenReport(reportId, c) {
    const result = await query(
        `UPDATE reports
         SET item_name       = COALESCE($1, item_name),
             category        = COALESCE($2, category),
             color           = COALESCE($3, color),
             brand           = COALESCE($4, brand),
             description     = COALESCE($5, description),
             location        = COALESCE($6, location),
             building        = COALESCE($7, building),
             floor           = COALESCE($8, floor),
             latitude        = COALESCE($9, latitude),
             longitude       = COALESCE($10, longitude),
             event_date      = COALESCE($11, event_date),
             event_time_from = COALESCE($12, event_time_from),
             event_time_to   = COALESCE($13, event_time_to)
         WHERE id = $14 AND status = 'open'
         RETURNING ${OWNER_COLUMNS}`,
        [
            c.itemName, c.category, c.color, c.brand, c.description, c.location,
            c.building, c.floor, c.latitude, c.longitude, c.eventDate,
            c.timeFrom, c.timeTo, reportId
        ]
    );

    return result.rows[0] || null;
}

async function closeOwnReport(reportId, userId, reason) {
    const result = await query(
        `UPDATE reports
         SET status = 'closed', close_reason = $3
         WHERE id = $1 AND user_id = $2 AND is_active = TRUE
           AND status IN ('open', 'expired')
         RETURNING id, status, close_reason`,
        [reportId, userId, reason]
    );

    return result.rows[0] || null;
}

// FR 5.4: an expired report can be re-opened once, for another 30 days.
async function reopenExpired(reportId, userId, days) {
    const result = await query(
        `UPDATE reports
         SET status = 'open',
             reopen_count = reopen_count + 1,
             expires_at = now() + make_interval(days => $3)
         WHERE id = $1 AND user_id = $2 AND is_active = TRUE
           AND status = 'expired' AND reopen_count = 0
         RETURNING id, status, reopen_count, expires_at`,
        [reportId, userId, days]
    );

    return result.rows[0] || null;
}

// FR 5.4: open reports past expires_at become Expired.
// userId limits it to one user's reports (used when they open "My reports").
async function expireDue(userId = null) {
    const result = await query(
        `UPDATE reports
         SET status = 'expired'
         WHERE status = 'open' AND is_active = TRUE AND expires_at <= now()
           AND ($1::uuid IS NULL OR user_id = $1)
         RETURNING id, user_id, item_name, report_type`,
        [userId]
    );

    return result.rows;
}

module.exports = {
    listByOwner,
    findActive,
    updateOpenReport,
    closeOwnReport,
    reopenExpired,
    expireDue
};
