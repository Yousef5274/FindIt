// =====================================================================
// SS10 Governance Service - Mahmoud Ahmed
// Provides IGovernance = IRetention + IRoles + IAudit (port ISupervision)
// Requires IAccount
// Components: Retention Manager, Disposal Manager, Role Manager, Audit Manager
// Every route here is for security supervisors only (FR 20.2).
// =====================================================================
const express = require("express");
const { authenticate } = require("../account/session/session.middleware");
const { requireRole } = require("./roles/roles.middleware");
const auditController = require("./audit/audit.controller");
const controller = require("./governance.controller");
const retentionManager = require("./retention/retention.manager");

const router = express.Router();
const supervisor = [authenticate, requireRole("supervisor")];

router.get("/governance/audit", ...supervisor, auditController.search);

router.get("/governance/users", ...supervisor, controller.users);
router.patch("/governance/users/:id/role", ...supervisor, controller.assignRole);
router.patch("/governance/users/:id/review-lock", ...supervisor, controller.reviewLock);

router.get("/governance/categories", ...supervisor, controller.categories);
router.patch("/governance/categories/:name", ...supervisor, controller.setRetention);
router.post("/governance/retention/run", ...supervisor, controller.runRetention);

router.get("/governance/disposals", ...supervisor, controller.disposals);
router.post("/governance/disposals/:id/decision", ...supervisor, controller.decideDisposal);

module.exports = {
    name: "Governance Service",
    router,

    jobs: [
        { name: "retention: queue items and purge closed cases (FR 19.2, 19.4)", everyMinutes: 24 * 60, run: () => retentionManager.runRetention() }
    ],

    requireRole,
    roles: require("./roles/roles.manager"),
    audit: require("./audit/audit.manager"),
    retention: retentionManager,
    disposal: require("./disposal/disposal.manager")
};
