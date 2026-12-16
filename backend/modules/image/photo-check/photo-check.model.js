// Photo Check Model: the report_images rows.
// `db` is either the shared pool or a transaction client.
const { pool } = require("../../../shared/database");

async function countPhotos(reportId, db = pool) {
    const result = await db.query(
        "SELECT COUNT(*)::int AS count FROM report_images WHERE report_id = $1",
        [reportId]
    );

    return result.rows[0].count;
}

async function insertPhoto(photo, db = pool) {
    const result = await db.query(
        `INSERT INTO report_images (
            report_id, image_url, storage_path, original_path, is_primary, is_blurred,
            exif_removed, quality_ok, quality_note, phash, dominant_color, suggested_color
         )
         VALUES ($1, $2, $3, $4, $5, $6, TRUE, TRUE, $7, $8, $9, $10)
         RETURNING id, report_id, image_url, is_primary, is_blurred, suggested_color`,
        [
            photo.reportId, photo.imageUrl, photo.storagePath, photo.originalPath,
            photo.isPrimary, photo.isBlurred, photo.qualityNote, photo.phash,
            photo.dominantColor, photo.suggestedColor
        ]
    );

    return result.rows[0];
}

// What anyone allowed to see the report gets: the public (blurred if needed) photo.
async function listPhotos(reportId) {
    const result = await pool.query(
        `SELECT id, image_url, is_primary, is_blurred
         FROM report_images
         WHERE report_id = $1
         ORDER BY is_primary DESC, created_at`,
        [reportId]
    );

    return result.rows;
}

// Everything the Match Service compares (never returned to users).
async function listForMatching(reportIds) {
    const result = await pool.query(
        `SELECT report_id, phash, dominant_color, ocr_text
         FROM report_images
         WHERE report_id = ANY($1::uuid[])`,
        [reportIds]
    );

    return result.rows;
}

async function findPhoto(photoId) {
    const result = await pool.query(
        `SELECT i.id, i.report_id, i.image_url, i.original_path, i.storage_path, i.is_blurred,
                i.ocr_text, r.category
         FROM report_images i
         JOIN reports r ON r.id = i.report_id
         WHERE i.id = $1`,
        [photoId]
    );

    return result.rows[0] || null;
}

module.exports = {
    countPhotos,
    insertPhoto,
    listPhotos,
    listForMatching,
    findPhoto
};
