// Where raw uploads wait on disk.
//   uploads/tmp   multer's raw uploads, deleted right after processing - never served
// Everything that is kept (public photos, originals, dispute evidence) lives in
// the database (see shared/storage.js): hosting disks are wiped or read-only.
const path = require("path");
const os = require("os");
const fs = require("fs");
const { onVercel } = require("./env");

// Vercel only allows writing to the system temp folder. UPLOAD_TMP_DIR can point elsewhere.
const TMP = process.env.UPLOAD_TMP_DIR
    || (onVercel ? path.join(os.tmpdir(), "findit-uploads") : path.join(__dirname, "..", "uploads", "tmp"));

const dirs = {
    tmp: TMP
};

try {
    fs.mkdirSync(dirs.tmp, { recursive: true });
} catch {
    // read-only app folder: fall back to the system temp folder
    dirs.tmp = path.join(os.tmpdir(), "findit-uploads");
    fs.mkdirSync(dirs.tmp, { recursive: true });
}

module.exports = dirs;
