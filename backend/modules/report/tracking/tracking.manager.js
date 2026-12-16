// Tracking Manager - implements ITracking (FR 5.1 - 5.4).
// Requires IImage (photos) and IMessage (expiry notice).
const trackingModel = require("./tracking.model");
const image = require("../../image");
const message = require("../../message");
const governance = require("../../governance");
const { MAX_PHOTOS, MIN_DESCRIPTION, readNumber, checkTimes, checkDate } = require("../report.form");
const { startMatching, readTextInBackground } = require("../report.matching");
const { removeUploadedFiles } = require("../../../shared/files");
const { badRequest, forbidden, notFound } = require("../../../shared/errors");

const REPORT_LIFETIME_DAYS = 30; // FR 5.4

const EDITABLE = [
    "item_name", "category", "color", "brand", "description", "location", "building",
    "floor", "latitude", "longitude", "event_date", "event_time_from", "event_time_to"
];
const pickEditable = row => Object.fromEntries(EDITABLE.map(field => [field, row[field]]));

// ITracking.myReports(userId) - FR 5.1: own reports with their status.
async function myReports(userId) {
    await expireReports(userId);
    return trackingModel.listByOwner(userId);
}

async function findOwnReport(userId, reportId) {
    const report = await trackingModel.findActive(reportId);

    if (!report) {
        throw notFound("Report not found.");
    }

    if (report.user_id !== userId) {
        throw forbidden("You can only change your own reports.");
    }

    return report;
}

const optional = value => {
    if (value === undefined || value === null) return null;
    const text = String(value).trim();
    return text === "" ? null : text;
};

// FR 5.2 Edit report - only while it is Open. Matching runs again afterwards.
async function editReport(userId, reportId, body = {}) {
    const report = await findOwnReport(userId, reportId);

    if (report.status !== "open") {
        throw badRequest("Only open reports can be updated.");
    }

    const changes = {
        itemName: optional(body.itemName),
        category: optional(body.category),
        color: optional(body.color),
        brand: optional(body.brand),
        description: optional(body.description),
        location: optional(body.location),
        building: optional(body.building),
        floor: optional(body.floor),
        latitude: readNumber(body.latitude, -90, 90, "Latitude"),
        longitude: readNumber(body.longitude, -180, 180, "Longitude"),
        eventDate: optional(body.eventDate),
        timeFrom: optional(body.timeFrom),
        timeTo: optional(body.timeTo)
    };

    if (changes.description !== null && changes.description.length < MIN_DESCRIPTION) {
        throw badRequest(`Description must contain at least ${MIN_DESCRIPTION} characters.`);
    }

    if (changes.eventDate) {
        checkDate(changes.eventDate);
    }

    checkTimes(
        changes.timeFrom || report.event_time_from?.slice(0, 5),
        changes.timeTo || report.event_time_to?.slice(0, 5)
    );

    const updated = await trackingModel.updateOpenReport(reportId, changes);

    if (!updated) {
        throw badRequest("Only open reports can be updated.");
    }

    await governance.audit.logAction({
        actorId: userId,
        action: "report.update",
        entityType: "report",
        entityId: reportId,
        before: pickEditable(report),
        after: pickEditable(updated)
    });

    await startMatching(reportId);
    return updated;
}

// ITracking.closeReport(reportId, reason) - FR 5.3: e.g. "found it myself", "no longer needed".
async function closeReport(userId, reportId, reason) {
    const text = typeof reason === "string" ? reason.trim() : "";

    if (!text) {
        throw badRequest("Please give a reason for closing the report.");
    }

    if (text.length > 200) {
        throw badRequest("The reason can be at most 200 characters.");
    }

    const closed = await trackingModel.closeOwnReport(reportId, userId, text);

    if (!closed) {
        throw notFound("Open report not found or you are not its owner.");
    }

    await governance.audit.logAction({
        actorId: userId,
        action: "report.close",
        entityType: "report",
        entityId: reportId,
        details: { reason: text }
    });

    return closed;
}

// FR 5.4: the owner re-opens an expired report - once.
async function reopenReport(userId, reportId) {
    const report = await findOwnReport(userId, reportId);

    if (report.status !== "expired") {
        throw badRequest("Only expired reports can be re-opened.");
    }

    const reopened = await trackingModel.reopenExpired(reportId, userId, REPORT_LIFETIME_DAYS);

    if (!reopened) {
        throw badRequest("A report can only be re-opened once.");
    }

    await governance.audit.logAction({
        actorId: userId,
        action: "report.reopen",
        entityType: "report",
        entityId: reportId
    });

    await startMatching(reportId);
    return reopened;
}

// FR 5.4: expire open reports after 30 days and tell their owners.
// Runs as a job every 15 minutes, and for one user when they open "My reports".
async function expireReports(userId = null) {
    const expired = await trackingModel.expireDue(userId);

    for (const report of expired) {
        await message.notification.notify(report.user_id, {
            title: "Your report has expired",
            message: `Your ${report.report_type} report "${report.item_name}" was open for ${REPORT_LIFETIME_DAYS} days and has expired. You can re-open it once from My reports.`,
            type: "report_expired",
            reportId: report.id
        });

        await governance.audit.logAction({
            action: "report.expire",
            entityType: "report",
            entityId: report.id
        });
    }

    return expired.length;
}

// FR 3.2 / 4.1 Add photos to your own report (at most 5 in total).
// Uploaded files are deleted again if anything fails.
async function attachPhotos(userId, reportId, files = []) {
    let photos = [];
    let saved;

    try {
        if (!files.length) {
            throw badRequest("Please select at least one image.");
        }

        const report = await findOwnReport(userId, reportId);

        if (!["open", "matched"].includes(report.status)) {
            throw badRequest("Photos can only be added to an open report.");
        }

        const current = await image.photoCheck.countPhotos(reportId);

        if (current + files.length > MAX_PHOTOS) {
            throw badRequest(`A report cannot contain more than ${MAX_PHOTOS} images.`);
        }

        photos = await image.photoCheck.preparePhotos(files, { category: report.category });
        saved = await image.photoCheck.savePhotos(reportId, photos);

        await governance.audit.logAction({
            actorId: userId,
            action: "report.photos_add",
            entityType: "report",
            entityId: reportId,
            details: { photos: files.length }
        });
    } catch (error) {
        await removeUploadedFiles(files);
        if (!saved) await image.photoCheck.discardPhotos(photos);
        throw error;
    }

    await startMatching(reportId);
    readTextInBackground(reportId, photos.length);
    return saved;
}

module.exports = {
    myReports,
    editReport,
    closeReport,
    reopenReport,
    expireReports,
    attachPhotos
};
