// Lost Report Manager - implements ILostReport (FR 3.1 - 3.5).
// Requires IImage (photos) and IMatch (matching starts after saving).
const lostReportModel = require("./lost-report.model");
const image = require("../../image");
const governance = require("../../governance");
const { readReportForm } = require("../report.form");
const { startMatching, readTextInBackground } = require("../report.matching");
const { encrypt } = require("../../../shared/crypto");
const { transaction } = require("../../../shared/database");
const { removeUploadedFiles } = require("../../../shared/files");
const { badRequest, forbidden, notFound } = require("../../../shared/errors");

const MAX_HIDDEN_DETAIL = 300;

function readHiddenDetail(value) {
    const hiddenDetail = typeof value === "string" ? value.trim() : "";

    if (hiddenDetail.length > MAX_HIDDEN_DETAIL) {
        throw badRequest(`The hidden detail can be at most ${MAX_HIDDEN_DETAIL} characters.`);
    }

    return hiddenDetail;
}

// ILostReport.createLostReport(ownerId, form) -> report
// FR 3.1 - 3.5. Photos (FR 3.2) can be sent in the same request.
// The hidden detail is encrypted before it is stored (FR 3.4).
async function createLostReport(ownerId, body = {}, files = []) {
    let report;
    let photos = [];

    try {
        const form = readReportForm(body, { type: "lost", photoCount: files.length });
        const hiddenDetail = readHiddenDetail(body.hiddenDetail);
        photos = await image.photoCheck.preparePhotos(files, { category: form.category });

        report = await transaction(async client => {
            const saved = await lostReportModel.insertLostReport(
                ownerId, form, encrypt(hiddenDetail), client
            );

            saved.images = await image.photoCheck.savePhotos(saved.id, photos, client);

            await governance.audit.logAction({
                actorId: ownerId,
                action: "report.create",
                entityType: "report",
                entityId: saved.id,
                details: { type: "lost", category: form.category, photos: files.length }
            }, client);

            return saved;
        });
    } catch (error) {
        await removeUploadedFiles(files);
        await image.photoCheck.discardPhotos(photos);
        throw error;
    }

    await startMatching(report.id);
    readTextInBackground(report.id, photos.length);
    return report;
}

// ILostReport.addHiddenDetail(reportId, text) - FR 3.4, add or replace it later.
// Only the owner, only on an open lost report. The value is never logged.
async function addHiddenDetail(ownerId, reportId, value) {
    const hiddenDetail = readHiddenDetail(value);

    if (!hiddenDetail) {
        throw badRequest("The hidden detail is required.");
    }

    const report = await lostReportModel.findReport(reportId);

    if (!report) {
        throw notFound("Report not found.");
    }

    if (report.user_id !== ownerId) {
        throw forbidden("You can only change your own reports.");
    }

    // lost: the owner's secret detail (FR 3.4); found: the finder's verification detail
    if (!["open", "matched"].includes(report.status)) {
        throw badRequest("A hidden detail can only be added to an open report.");
    }

    await lostReportModel.setHiddenDetail(reportId, encrypt(hiddenDetail));

    await governance.audit.logAction({
        actorId: ownerId,
        action: "report.hidden_detail",
        entityType: "report",
        entityId: reportId
    });
}

module.exports = {
    createLostReport,
    addHiddenDetail
};
