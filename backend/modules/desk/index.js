// =====================================================================
// SS7 Desk Service - Ali Adel Ali
// Provides IDesk = IIntake + IVerification + IDispute (port IDeskOps)
// Requires IImage, IMatch, IClaim, IMessage, IGovernance (+ IReport for the found report)
// Components: Label Manager, Intake Manager, Verification Manager, Dispute Manager
// =====================================================================
const express = require("express");
const upload = require("../../shared/middleware/upload");
const { uploadEvidence } = require("../../shared/middleware/upload");
const { authenticate } = require("../account/session/session.middleware");
const { requireRole } = require("../governance/roles/roles.middleware");
const controller = require("./desk.controller");

const router = express.Router();
const officer = [authenticate, requireRole("guard")];          // guards and supervisors
const supervisor = [authenticate, requireRole("supervisor")];

// FR 14 intake
router.post("/desk/items", ...officer, upload.array("images", 5), controller.logItem);
router.get("/desk/items", ...officer, controller.items);
router.get("/desk/items/:id", ...officer, controller.item);
router.patch("/desk/items/:id/shelf", ...officer, controller.moveItem);

// FR 15 verification, FR 14.4 release
router.get("/desk/claims", ...officer, controller.pendingClaims);
router.get("/desk/claims/decisions", ...officer, controller.recentDecisions);
router.get("/desk/claims/:id", ...officer, controller.claimDetails);
router.post("/desk/claims/:id/decision", ...officer, controller.decide);
router.get("/desk/handovers", ...officer, controller.handovers);
router.post("/desk/release", ...officer, controller.release);

// FR 17 disputes (claimants see their own; supervisors decide)
router.get("/disputes", authenticate, controller.disputes);
router.get("/disputes/:id", authenticate, controller.dispute);
router.post("/disputes/:id/evidence", authenticate, uploadEvidence.single("file"), controller.addEvidence);
router.get("/disputes/:id/evidence/:evidenceId", authenticate, controller.evidenceFile);
router.post("/disputes/:id/decision", ...supervisor, controller.decideDispute);

module.exports = {
    name: "Desk Service",
    router,

    label: require("./label/label.manager"),
    intake: require("./intake/intake.manager"),
    verification: require("./verification/verification.manager"),
    dispute: require("./dispute/dispute.manager")
};
