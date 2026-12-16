// Retention Model: retention periods per category, and the cases they apply to.
const { query } = require("../../../shared/database");

async function listCategories() {
    const result = await query(
        `SELECT name, is_high_value, retention_days, updated_at
         FROM item_categories
         ORDER BY name = 'Other', name`
    );

    return result.rows;
}

async function findCategory(name) {
    const result = await query("SELECT name, retention_days FROM item_categories WHERE name = $1", [name]);
    return result.rows[0] || null;
}

async function setRetention(name, days, supervisorId) {
    const result = await query(
        `UPDATE item_categories SET retention_days = $2, updated_by = $3, updated_at = now()
         WHERE name = $1
         RETURNING name, is_high_value, retention_days, updated_at`,
        [name, days, supervisorId]
    );

    return result.rows[0];
}

// FR 19.2: items stored at the desk past their category's retention period,
// with no disposal request waiting and none rejected in the last 30 days.
async function itemsPastRetention() {
    const result = await query(
        `SELECT d.id AS desk_item_id, r.category, c.is_high_value
         FROM desk_items d
         JOIN reports r ON r.id = d.report_id
         JOIN item_categories c ON c.name = r.category
         WHERE d.status = 'stored'
           AND d.created_at + make_interval(days => c.retention_days) <= now()
           AND NOT EXISTS (
               SELECT 1 FROM disposal_requests q
               WHERE q.desk_item_id = d.id
                 AND (q.status = 'pending' OR (q.status = 'rejected' AND q.decided_at > now() - interval '30 days'))
           )`
    );

    return result.rows;
}

// FR 19.4: closed cases whose retention period has ended and that still hold personal data.
async function closedCasesToPurge() {
    const result = await query(
        `SELECT r.id
         FROM reports r
         JOIN item_categories c ON c.name = r.category
         WHERE r.status IN ('closed', 'recovered', 'expired')
           AND r.updated_at + make_interval(days => c.retention_days) <= now()
           AND (
               r.private_detail IS NOT NULL
               OR EXISTS (SELECT 1 FROM claims k WHERE k.report_id = r.id AND k.private_answer <> '')
               OR EXISTS (SELECT 1 FROM report_images i WHERE i.report_id = r.id AND i.original_path IS NOT NULL)
               OR EXISTS (SELECT 1 FROM conversations v JOIN messages m ON m.conversation_id = v.id WHERE v.report_id = r.id)
           )`
    );

    return result.rows.map(row => row.id);
}

// Removes the personal data of one closed case (call filesOfCase first for the files).
async function purgeCase(client, reportId) {
    await client.query(
        "UPDATE report_images SET original_path = NULL, ocr_text = NULL WHERE report_id = $1",
        [reportId]
    );
    await client.query("UPDATE reports SET private_detail = NULL WHERE id = $1", [reportId]);
    await client.query("UPDATE claims SET private_answer = '' WHERE report_id = $1", [reportId]);
    await client.query(
        "DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE report_id = $1)",
        [reportId]
    );

    const evidence = await client.query(
        `UPDATE dispute_evidence SET file_url = '', note = NULL
         WHERE dispute_id IN (SELECT id FROM disputes WHERE report_id = $1) AND file_url <> ''
         RETURNING id`,
        [reportId]
    );

    return { evidence: evidence.rowCount };
}

async function filesOfCase(reportId) {
    const photos = await query(
        "SELECT original_path FROM report_images WHERE report_id = $1 AND original_path IS NOT NULL",
        [reportId]
    );
    const evidence = await query(
        `SELECT file_url FROM dispute_evidence
         WHERE dispute_id IN (SELECT id FROM disputes WHERE report_id = $1) AND file_url <> ''`,
        [reportId]
    );

    return {
        originals: photos.rows.map(row => row.original_path),
        evidence: evidence.rows.map(row => row.file_url)
    };
}

module.exports = {
    listCategories,
    findCategory,
    setRetention,
    itemsPastRetention,
    closedCasesToPurge,
    purgeCase,
    filesOfCase
};
