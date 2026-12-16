// Found Report Controller: HTTP endpoints for IFoundReport.
const foundReportManager = require("./found-report.manager");

// POST /reports/found - multipart/form-data with 1 to 5 "images"
async function create(req, res) {
    const report = await foundReportManager.createFoundReport(req.user.id, req.body, req.files);

    res.status(201).json({
        success: true,
        message: "Found report created successfully.",
        report
    });
}

async function setCustody(req, res) {
    const report = await foundReportManager.setCustody(req.user.id, req.params.id, req.body?.custody);

    res.status(200).json({
        success: true,
        message: "Custody updated.",
        report
    });
}

module.exports = {
    create,
    setCustody
};
