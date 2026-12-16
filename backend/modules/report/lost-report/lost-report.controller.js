// Lost Report Controller: HTTP endpoints for ILostReport.
const lostReportManager = require("./lost-report.manager");

// POST /reports/lost - JSON, or multipart/form-data with up to 5 "images"
async function create(req, res) {
    const report = await lostReportManager.createLostReport(req.user.id, req.body, req.files);

    res.status(201).json({
        success: true,
        message: "Lost report created successfully.",
        report
    });
}

async function setHiddenDetail(req, res) {
    await lostReportManager.addHiddenDetail(req.user.id, req.params.id, req.body?.hiddenDetail);

    res.status(200).json({
        success: true,
        message: "Hidden detail saved."
    });
}

module.exports = {
    create,
    setHiddenDetail
};
