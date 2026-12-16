// Analytics Controller: HTTP endpoints for IRecovery, IHotspot, IAgeing and IExport.
const recoveryManager = require("./recovery/recovery.manager");
const hotspotManager = require("./hotspot/hotspot.manager");
const ageingManager = require("./ageing/ageing.manager");
const exportManager = require("./export/export.manager");
const governance = require("../governance");
const { badRequest } = require("../../shared/errors");

async function summary(req, res) {
    res.status(200).json({ success: true, summary: await recoveryManager.summary() });
}

async function recovery(req, res) {
    res.status(200).json({ success: true, ...(await recoveryManager.recoveryRate(req.query)) });
}

async function hotspots(req, res) {
    const [map, top] = await Promise.all([hotspotManager.heatmap(req.query), hotspotManager.topPlaces(req.query)]);
    res.status(200).json({ success: true, ...map, topPlaces: top.places });
}

async function ageing(req, res) {
    const [buckets, oldest] = await Promise.all([ageingManager.unclaimedAgeing(), ageingManager.oldestItems(req.query)]);
    res.status(200).json({ success: true, ...buckets, oldest });
}

async function exportReport(req, res) {
    const format = req.query.format || "csv";

    if (!["csv", "pdf"].includes(format)) {
        throw badRequest("format must be csv or pdf.");
    }

    const file = format === "pdf"
        ? await exportManager.exportPdf(req.params.name, req.query)
        : await exportManager.exportCsv(req.params.name, req.query);

    await governance.audit.logAction({
        actorId: req.user.id, action: "analytics.export", entityType: "report", details: { name: req.params.name, format }
    });

    res.set("Content-Type", format === "pdf" ? "application/pdf" : "text/csv; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="${file.fileName}"`);
    res.status(200).send(file.content);
}

module.exports = {
    summary,
    recovery,
    hotspots,
    ageing,
    exportReport
};
