// Found Report Manager - implements IFoundReport (FR 4.1 - 4.4).
// Requires ITracking, IImage (photos) and IMatch (matching starts right after saving).
// The finder may add a hidden verification detail (e.g. what is inside the
// wallet): never shown to anyone, used to check a claimant's answer (FR 12.2).
const foundReportModel = require("./found-report.model");
const image = require("../../image");
const governance = require("../../governance");
const { readReportForm } = require("../report.form");
const { startMatching, readTextInBackground } = require("../report.matching");
const { encrypt } = require("../../../shared/crypto");
const { transaction } = require("../../../shared/database");
const { removeUploadedFiles } = require("../../../shared/files");
const { badRequest, forbidden, notFound } = require("../../../shared/errors");

const CUSTODY = ["with_finder", "at_desk"];
const MAX_HIDDEN_DETAIL = 300;

function readCustody(value) {
    const custody = value || "with_finder";

    if (!CUSTODY.includes(custody)) {
        throw badRequest("Custody must be with_finder or at_desk.");
    }

    return custody;
}

function readHiddenDetail(value) {
    const text = typeof value === "string" ? value.trim() : "";

    if (text.length > MAX_HIDDEN_DETAIL) {
        throw badRequest(`The hidden detail can be at most ${MAX_HIDDEN_DETAIL} characters.`);
    }

    return text;
}

// IFoundReport.createFoundReport(finderId, form) -> report
// FR 4.1 1-5 photos + category + description; FR 4.2 place and time;
// FR 4.3 custody; FR 4.4 matching starts immediately.
// options.client: run inside the caller's transaction (the Desk Service's intake).
async function createFoundReport(finderId, body = {}, files = [], options = {}) {
    let report;
    let photos = [];

    try {
        const form = readReportForm(body, { type: "found", photoCount: files.length });
        const custody = readCustody(body.custody);
        const hiddenDetail = readHiddenDetail(body.hiddenDetail);
        photos = await image.photoCheck.preparePhotos(files, { category: form.category });

        const save = async client => {
            const saved = await foundReportModel.insertFoundReport(finderId, form, custody, encrypt(hiddenDetail), client);
            saved.images = await image.photoCheck.savePhotos(saved.id, photos, client);

            await governance.audit.logAction({
                actorId: finderId,
                action: "report.create",
                entityType: "report",
                entityId: saved.id,
                details: { type: "found", category: form.category, custody, photos: files.length }
            }, client);

            if (options.afterSave) {
                await options.afterSave(saved, client);
            }

            return saved;
        };

        report = await transaction(save);
    } catch (error) {
        await removeUploadedFiles(files);
        await image.photoCheck.discardPhotos(photos);
        throw error;
    }

    await startMatching(report.id);
    readTextInBackground(report.id, photos.length);
    return report;
}

// IFoundReport.setCustody(reportId, atDesk) - FR 4.3: the finder updates
// where the item is, e.g. after handing it in at the security desk.
async function setCustody(finderId, reportId, value) {
    const custody = readCustody(value);
    const report = await foundReportModel.findReport(reportId);

    if (!report) {
        throw notFound("Report not found.");
    }

    if (report.user_id !== finderId) {
        throw forbidden("You can only change your own reports.");
    }

    if (report.report_type !== "found" || !["open", "matched"].includes(report.status)) {
        throw badRequest("Custody can only be changed on an open found report.");
    }

    const updated = await foundReportModel.updateCustody(reportId, custody);

    await governance.audit.logAction({
        actorId: finderId,
        action: "report.custody",
        entityType: "report",
        entityId: reportId,
        before: { custody: report.custody },
        after: { custody }
    });

    return updated;
}

module.exports = {
    createFoundReport,
    setCustody
};
