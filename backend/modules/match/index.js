// =====================================================================
// SS4 Match Service - Ahmed Ataf
// Provides IMatch = ICandidates + IRanking + IFeedback (port IStudentPortal)
// Requires IImage, IMessage
// Components: Candidate Manager, Score Manager, Ranking Manager, Feedback Manager
// =====================================================================
const express = require("express");
const { authenticate } = require("../account/session/session.middleware");
const controller = require("./match.controller");
const candidateManager = require("./candidate/candidate.manager");

const router = express.Router();

router.get("/reports/:id/matches", authenticate, controller.reportMatches);
router.get("/matches/:id", authenticate, controller.whyMatched);
router.post("/matches/:id/confirm", authenticate, controller.confirm);
router.post("/matches/:id/reject", authenticate, controller.reject);

module.exports = {
    name: "Match Service",
    router,

    jobs: [
        { name: "re-match open reports (FR 11.4)", everyMinutes: 60, run: () => candidateManager.rematchOpen() }
    ],

    candidate: candidateManager,
    score: require("./score/score.manager"),
    ranking: require("./ranking/ranking.manager"),
    feedback: require("./feedback/feedback.manager")
};
