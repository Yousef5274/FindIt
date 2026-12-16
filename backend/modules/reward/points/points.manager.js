// Points Manager - implements IPoints (FR 16.1).
// The finder earns reputation points after each verified return (the handover
// was confirmed by both QR scans). High-value items earn a bonus.
const rewardModel = require("../reward.model");
const badgeManager = require("../badge/badge.manager");
const message = require("../../message");

const POINTS_PER_RETURN = 50;
const HIGH_VALUE_BONUS = 25;

// IPoints.awardPoints(userId, returnId) - inside the Claim Service's closing transaction.
async function awardPoints(finderId, { claimId, reportId, itemName, highValue }, client) {
    if (await rewardModel.alreadyRewarded(client, claimId)) {
        return null;
    }

    const points = POINTS_PER_RETURN + (highValue ? HIGH_VALUE_BONUS : 0);
    const balance = await rewardModel.addPoints(client, {
        userId: finderId,
        points,
        reason: `Verified return: ${itemName}`.slice(0, 200),
        reportId,
        claimId
    });

    const badges = await badgeManager.checkBadges(finderId, client);

    await message.notification.notify(finderId, {
        title: `+${points} points`,
        message: `Thank you, Sherlock! "${itemName}" is back with its owner.` +
            (badges.length ? ` New badge: ${badges.map(b => b.name).join(", ")}.` : ""),
        type: "reward",
        reportId
    }, client);

    return { points, balance, badges };
}

// IPoints.getPoints(userId)
async function getPoints(userId) {
    const row = await rewardModel.balance(userId);
    return row ? { points: row.points, returns: row.returns } : { points: 0, returns: 0 };
}

async function history(userId) {
    return rewardModel.history(userId);
}

module.exports = {
    POINTS_PER_RETURN,
    HIGH_VALUE_BONUS,
    awardPoints,
    getPoints,
    history
};
