// Privacy Blur Manager - implements IBlur (FR 10.1, 10.3, 10.4).
// FR 10.1: photos of items that carry ID fields or a personal photo (ID cards,
// student cards, licences) are blurred for everyone; the face / ID-field
// detector is the category itself, chosen by the finder or the officer.
// FR 10.3: the unblurred original is served only to security staff.
// FR 10.4: ID numbers in any text are masked down to their last 3 digits.
const photoCheckModel = require("../photo-check/photo-check.model");
const processing = require("../image.processing");
const governance = require("../../governance");
const storage = require("../../../shared/storage");
const { maskIdNumbers } = require("../../../shared/text");
const { forbidden, notFound } = require("../../../shared/errors");

const BLURRED_CATEGORIES = ["ID & Cards"];

function shouldBlur(category) {
    return BLURRED_CATEGORIES.includes(category);
}

async function blurBuffer(buffer) {
    return processing.blur(buffer);
}

// IBlur.blurPrivate(photoId) - whether this photo is shown blurred.
async function blurPrivate(photoId) {
    const photo = await photoCheckModel.findPhoto(photoId);

    if (!photo) {
        throw notFound("Photo not found.");
    }

    return { photoId, isBlurred: photo.is_blurred };
}

// IBlur.viewOriginal(photoId, staff) - FR 10.3: the unblurred original file.
async function viewOriginal(photoId, user) {
    if (!governance.roles.hasRole(user, "guard")) {
        throw forbidden("Only security staff can see original photos.");
    }

    const photo = await photoCheckModel.findPhoto(photoId);

    if (!photo || !photo.original_path) {
        throw notFound("Original photo not found.");
    }

    await governance.audit.logAction({
        actorId: user.id,
        action: "image.view_original",
        entityType: "report_image",
        entityId: photoId
    });

    const file = await storage.read("original", photo.original_path);

    if (!file) {
        throw notFound("Original photo not found.");
    }

    return file;
}

module.exports = {
    BLURRED_CATEGORIES,
    shouldBlur,
    blurBuffer,
    blurPrivate,
    viewOriginal,
    maskIds: maskIdNumbers
};
