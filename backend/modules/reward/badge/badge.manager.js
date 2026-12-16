// Badge Manager - implements IBadge (internal to the Reward Service) (FR 16.2).
// Badges after 1, 5 and 10 verified returns (First Return, Super Sherlock, Legend Sherlock).
const rewardModel = require("../reward.model");

// IBadge.badgesOf(userId)
async function badgesOf(userId) {
    return rewardModel.badgesOf(userId);
}

async function allBadges() {
    return rewardModel.allBadges();
}

// IBadge.checkBadges(userId) -> the badges just earned (inside the caller's transaction)
async function checkBadges(userId, client) {
    const returns = await rewardModel.countReturns(client, userId);
    return rewardModel.grantEarnedBadges(client, userId, returns);
}

module.exports = {
    badgesOf,
    allBadges,
    checkBadges
};
