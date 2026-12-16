// =====================================================================
// SS9 Analytics Service - Mahmoud Ahmed
// Provides IAnalytics = IHotspot + IRecovery + IExport + IAgeing (port ISupervision)
// Requires IReport, IDesk (read-only statistics over their data)
// Components: Hotspot Manager, Recovery Manager, Export Manager, Ageing Manager
// =====================================================================
const express = require("express");
const { authenticate } = require("../account/session/session.middleware");
const { requireRole } = require("../governance/roles/roles.middleware");
const controller = require("./analytics.controller");

const router = express.Router();

// the live counters are useful to officers too; the reports are for supervisors (FR 18)
router.get("/analytics/summary", authenticate, requireRole("guard"), controller.summary);
router.get("/analytics/recovery", authenticate, requireRole("supervisor"), controller.recovery);
router.get("/analytics/hotspots", authenticate, requireRole("supervisor"), controller.hotspots);
router.get("/analytics/ageing", authenticate, requireRole("supervisor"), controller.ageing);
router.get("/analytics/export/:name", authenticate, requireRole("supervisor"), controller.exportReport);

module.exports = {
    name: "Analytics Service",
    router,

    hotspot: require("./hotspot/hotspot.manager"),
    recovery: require("./recovery/recovery.manager"),
    export: require("./export/export.manager"),
    ageing: require("./ageing/ageing.manager")
};
