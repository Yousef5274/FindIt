// OCR Manager - implements IOcr (FR 10.2).
// Reads serial numbers, names and ID numbers from photos (tesseract.js) and
// stores the text for matching only: it is never shown to students, and staff
// see ID numbers masked (FR 10.4).
// OCR runs in the background after a report is saved, so the student never
// waits for it. If it fails, matching simply goes on without it (NFR 2).
// Set OCR_ENABLED=false to switch it off (e.g. in tests).
const os = require("os");
const path = require("path");
const ocrModel = require("./ocr.model");
const storage = require("../../../shared/storage");
const { codes } = require("../../../shared/text");

const TIMEOUT_MS = 30000;
const MAX_TEXT = 2000;

let workerPromise = null;

function enabled() {
    return process.env.OCR_ENABLED !== "false";
}

function worker() {
    if (!workerPromise) {
        const Tesseract = require("tesseract.js");
        workerPromise = Tesseract.createWorker("eng", 1, {
            cachePath: path.join(os.tmpdir(), "findit-tesseract")
        }).catch(error => {
            workerPromise = null;
            throw error;
        });
    }

    return workerPromise;
}

function withTimeout(promise) {
    return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error("OCR timed out")), TIMEOUT_MS).unref())
    ]);
}

// IOcr.extractText(image) - the text in an image (file path or Buffer; '' if none / disabled).
async function extractText(image) {
    if (!enabled()) {
        return "";
    }

    const ocr = await worker();
    const { data } = await withTimeout(ocr.recognize(image));

    return (data.text || "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
}

// IOcr.serialNumbers(photoId) - serial-number-like codes found in the photo.
async function serialNumbers(photoId) {
    return codes(await ocrModel.textOfPhoto(photoId));
}

// Reads every photo of a report and stores the text. Returns the number of photos read.
async function processReport(reportId, { suggestBrand } = {}) {
    if (!enabled()) {
        return 0;
    }

    const photos = await ocrModel.photosOfReport(reportId);

    for (const photo of photos) {
        const file = await storage.read("original", photo.original_path);

        if (!file) {
            continue;
        }

        const text = await extractText(file.data);
        await ocrModel.saveText(photo.id, text || null, suggestBrand ? suggestBrand(text) : null);
    }

    return photos.length;
}

// Runs processReport after the response is sent, then calls `then` (e.g. re-match).
function processInBackground(reportId, options = {}, then) {
    if (!enabled()) {
        return;
    }

    setImmediate(async () => {
        try {
            const read = await processReport(reportId, options);

            if (read && then) {
                await then(reportId);
            }
        } catch (error) {
            console.error(`OCR failed for report ${reportId}:`, error.message);
        }
    });
}

async function stop() {
    if (workerPromise) {
        const ocr = await workerPromise.catch(() => null);
        workerPromise = null;
        await ocr?.terminate();
    }
}

module.exports = {
    enabled,
    extractText,
    serialNumbers,
    processReport,
    processInBackground,
    stop
};
