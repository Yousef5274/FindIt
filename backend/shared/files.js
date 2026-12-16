// Deletes files multer saved for a request that then failed.
const fs = require("fs");

async function removeUploadedFiles(files = []) {
    await Promise.all(
        files.map(file => fs.promises.unlink(file.path).catch(() => {}))
    );
}

module.exports = {
    removeUploadedFiles
};
