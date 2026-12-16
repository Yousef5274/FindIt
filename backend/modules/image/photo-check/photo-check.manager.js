// Photo Check Manager - implements IPhotoCheck (FR 9.1, 9.2, 9.4).
// Every uploaded photo is checked for blur / low light (FR 9.1), cropped around
// the object (FR 9.2) and stripped of EXIF location data (FR 9.4). The cleaned
// original is kept privately for security staff (FR 10.3); the public copy is
// blurred when the category may show ID fields or faces (FR 10.1).
const fs = require("fs");
const crypto = require("crypto");
const photoCheckModel = require("./photo-check.model");
const processing = require("../image.processing");
const privacyBlur = require("../privacy-blur/privacy-blur.manager");
const storage = require("../../../shared/storage");
const { badRequest } = require("../../../shared/errors");

async function countPhotos(reportId, client) {
    return photoCheckModel.countPhotos(reportId, client);
}

// IPhotoCheck.checkPhoto(photo) - FR 9.1: { ok, note } for a file or buffer.
async function checkPhoto(input) {
    return processing.checkQuality(input);
}

// IPhotoCheck.cropPhoto(photo) - FR 9.2 (+ 9.4): a clean JPEG buffer.
async function cropPhoto(input) {
    return processing.cleanAndCrop(input);
}

async function removeFile(file) {
    if (file) {
        await fs.promises.unlink(file).catch(() => {});
    }
}

// Deletes the files of photos that were prepared but not saved.
async function discardPhotos(prepared = []) {
    await Promise.all([
        storage.remove("public", prepared.map(photo => photo.storagePath)),
        storage.remove("original", prepared.map(photo => photo.originalPath))
    ]).catch(error => console.error("Could not discard photos:", error.message));
}

// Checks and processes uploaded files (from multer) before the report is saved.
// Throws 400 naming the photo to retake. The raw uploads are always deleted.
async function preparePhotos(files = [], { category } = {}) {
    const prepared = [];

    try {
        for (let index = 0; index < files.length; index++) {
            const quality = await checkPhoto(files[index].path).catch(() => ({
                ok: false,
                note: "This file could not be read as a photo."
            }));

            if (!quality.ok) {
                const which = files.length > 1 ? `Photo ${index + 1}: ` : "";
                throw badRequest(`${which}${quality.note}`);
            }

            const clean = await cropPhoto(files[index].path);
            const blurred = privacyBlur.shouldBlur(category);
            const name = `${crypto.randomUUID()}.jpg`;

            prepared.push({ storagePath: name, originalPath: name });
            await storage.save("original", name, clean);
            await storage.save("public", name, blurred ? await privacyBlur.blurBuffer(clean) : clean);

            const dominant = await processing.dominantColor(clean);

            Object.assign(prepared[prepared.length - 1], {
                imageUrl: `/uploads/reports/${name}`,
                isBlurred: blurred,
                qualityNote: `brightness ${quality.brightness}, sharpness ${quality.sharpness}`,
                phash: await processing.fingerprint(clean),
                dominantColor: dominant,
                suggestedColor: processing.colorName(dominant)
            });
        }

        return prepared;
    } catch (error) {
        await discardPhotos(prepared);
        throw error;
    } finally {
        await Promise.all(files.map(file => removeFile(file.path)));
    }
}

// Saves prepared photos for a report; the first photo of a report is its primary photo.
// Pass a transaction client to save them inside that transaction.
async function savePhotos(reportId, prepared, client) {
    const existing = await photoCheckModel.countPhotos(reportId, client);
    const saved = [];

    for (let index = 0; index < prepared.length; index++) {
        saved.push(await photoCheckModel.insertPhoto({
            reportId,
            ...prepared[index],
            isPrimary: existing === 0 && index === 0
        }, client));
    }

    return saved;
}

async function listPhotos(reportId) {
    return photoCheckModel.listPhotos(reportId);
}

async function listForMatching(reportIds) {
    return reportIds.length ? photoCheckModel.listForMatching(reportIds) : [];
}

module.exports = {
    countPhotos,
    checkPhoto,
    cropPhoto,
    preparePhotos,
    discardPhotos,
    savePhotos,
    listPhotos,
    listForMatching
};
