// =====================================================================
// SS5 Claim Service - Youssef Ahmed Saad
// Provides IClaim = IOwnership + IHandoverPlan + IToken + IClosure (ports IStudentPortal, IDeskOps)
// Requires IMatch, IGovernance, IMessage, IReward
// Components: Ownership Manager, Handover Plan Manager, Token Manager, Closure Manager
// =====================================================================
const express = require("express");
const { authenticate } = require("../account/session/session.middleware");
const controller = require("./claim.controller");
const closureManager = require("./closure/closure.manager");

const router = express.Router();

router.get("/reports/:id/claim", authenticate, controller.question);
router.post("/claims", authenticate, controller.submit);
router.get("/claims/mine", authenticate, controller.mine);

router.get("/handovers", authenticate, controller.handovers);
router.post("/handovers/scan", authenticate, controller.scan);
router.get("/handovers/:id", authenticate, controller.plan);
router.patch("/handovers/:id/method", authenticate, controller.chooseMethod);
router.get("/handovers/:id/token", authenticate, controller.token);

module.exports = {
    name: "Claim Service",
    router,

    jobs: [
        { name: "cancel handovers not done in 48 hours (FR 13.5)", everyMinutes: 15, run: () => closureManager.cancelExpired() }
    ],

    ownership: require("./ownership/ownership.manager"),
    handoverPlan: require("./handover-plan/handover-plan.manager"),
    token: require("./token/token.manager"),
    closure: closureManager
};
