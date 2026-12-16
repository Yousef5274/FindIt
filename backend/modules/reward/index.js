// =====================================================================
// SS8 Reward Service - Youssef Ahmed Saad
// Provides IReward = IPoints + IRedemption + ILeaderboard (port IStudentPortal)
// Requires IMessage (reward notifications)
// Components: Badge Manager, Points Manager, Redemption Manager, Leaderboard Manager
// =====================================================================
const express = require("express");
const { authenticate } = require("../account/session/session.middleware");
const controller = require("./reward.controller");

const router = express.Router();

router.get("/rewards/me", authenticate, controller.mine);
router.get("/rewards/leaderboard", authenticate, controller.leaderboard);
router.get("/rewards/items", authenticate, controller.items);
router.post("/rewards/items/:id/redeem", authenticate, controller.redeem);

module.exports = {
    name: "Reward Service",
    router,

    badge: require("./badge/badge.manager"),
    points: require("./points/points.manager"),
    redemption: require("./redemption/redemption.manager"),
    leaderboard: require("./leaderboard/leaderboard.manager")
};
