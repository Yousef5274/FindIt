// File uploads (multipart/form-data).
//   upload          photos: JPEG, PNG or WebP, 5 MB each, at most 5 (FR 3.2, 4.1).
//                   Saved to uploads/tmp; the Image Service processes them.
//   uploadEvidence  dispute evidence: a photo or a PDF, 4 MB (FR 17.2).
//   The browser shrinks photos before sending them: Vercel accepts at most 4.5 MB per request.
//                   Also saved to uploads/tmp; the Dispute manager moves it into the database.
const multer = require("multer");
const path = require("path");
const crypto = require("crypto");
const dirs = require("../paths");
const { badRequest } = require("../errors");

const EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf"
};

function storageIn(directory) {
    return multer.diskStorage({
        destination: (req, file, cb) => cb(null, directory),
        // the name never comes from the user
        filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}${EXTENSIONS[file.mimetype] || path.extname(file.originalname).toLowerCase()}`)
    });
}

function only(types, message) {
    return (req, file, cb) => {
        if (!types.includes(file.mimetype)) {
            return cb(badRequest(message));
        }

        cb(null, true);
    };
}

const upload = multer({
    storage: storageIn(dirs.tmp),
    fileFilter: only(["image/jpeg", "image/png", "image/webp"], "Only JPEG, PNG and WebP images are allowed."),
    limits: { fileSize: 5 * 1024 * 1024, files: 5 }
});

const uploadEvidence = multer({
    storage: storageIn(dirs.tmp),
    fileFilter: only(["image/jpeg", "image/png", "image/webp", "application/pdf"], "Evidence must be a JPEG, PNG or WebP photo, or a PDF."),
    // 4 MB: the hosting (Vercel) refuses whole requests over 4.5 MB
    limits: { fileSize: 4 * 1024 * 1024, files: 1 }
});

module.exports = upload;
module.exports.uploadEvidence = uploadEvidence;
