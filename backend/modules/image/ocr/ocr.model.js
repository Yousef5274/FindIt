// OCR Model: the text read from a report's photos.
const { query } = require("../../../shared/database");

async function photosOfReport(reportId) {
    const result = await query(
        "SELECT id, original_path FROM report_images WHERE report_id = $1 AND original_path IS NOT NULL",
        [reportId]
    );

    return result.rows;
}

async function saveText(photoId, text, brand) {
    await query(
        "UPDATE report_images SET ocr_text = $2, suggested_brand = COALESCE($3, suggested_brand) WHERE id = $1",
        [photoId, text, brand]
    );
}

async function textOfPhoto(photoId) {
    const result = await query("SELECT ocr_text FROM report_images WHERE id = $1", [photoId]);
    return result.rows[0]?.ocr_text || null;
}

module.exports = {
    photosOfReport,
    saveText,
    textOfPhoto
};
