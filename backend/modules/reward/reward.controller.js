// Reward Controller: HTTP endpoints for IPoints, IRedemption and ILeaderboard.
const pointsManager = require("./points/points.manager");
const badgeManager = require("./badge/badge.manager");
const redemptionManager = require("./redemption/redemption.manager");
const leaderboardManager = require("./leaderboard/leaderboard.manager");

async function mine(req, res) {
    const [points, badges, allBadges, rank, history, redemptions] = await Promise.all([
        pointsManager.getPoints(req.user.id),
        badgeManager.badgesOf(req.user.id),
        badgeManager.allBadges(),
        leaderboardManager.myRank(req.user.id),
        pointsManager.history(req.user.id),
        redemptionManager.myRedemptions(req.user.id)
    ]);

    res.status(200).json({ success: true, ...points, badges, allBadges, rank, history, redemptions });
}

async function leaderboard(req, res) {
    res.status(200).json({ success: true, ...(await leaderboardManager.topFinders()) });
}

async function items(req, res) {
    res.status(200).json({ success: true, rewards: await redemptionManager.listRewards() });
}

async function redeem(req, res) {
    const redemption = await redemptionManager.redeem(req.user, req.params.id);
    res.status(201).json({ success: true, message: `Enjoy! Your voucher code is ${redemption.voucher_code}.`, redemption });
}

module.exports = {
    mine,
    leaderboard,
    items,
    redeem
};
