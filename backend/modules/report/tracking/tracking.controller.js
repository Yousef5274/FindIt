// Tracking Controller: HTTP endpoints for ITracking.
const trackingManager = require("./tracking.manager");

async function myReports(req, res) {
    const reports = await trackingManager.myReports(req.user.id);

    res.status(200).json({
        success: true,
        count: reports.length,
        reports
    });
}

async function edit(req, res) {
    const report = await trackingManager.editReport(req.user.id, req.params.id, req.body);

    res.status(200).json({
        success: true,
        message: "Report updated successfully.",
        report
    });
}

async function close(req, res) {
    const report = await trackingManager.closeReport(req.user.id, req.params.id, req.body?.reason);

    res.status(200).json({
        success: true,
        message: "Report closed successfully.",
        report
    });
}

async function reopen(req, res) {
    const report = await trackingManager.reopenReport(req.user.id, req.params.id);

    res.status(200).json({
        success: true,
        message: "Report re-opened for another 30 days.",
        report
    });
}

async function attachPhotos(req, res) {
    const images = await trackingManager.attachPhotos(req.user.id, req.params.id, req.files);

    res.status(201).json({
        success: true,
        message: "Images uploaded successfully.",
        images
    });
}

module.exports = {
    myReports,
    edit,
    close,
    reopen,
    attachPhotos
};
