// Redemption Manager - implements IRedemption (FR 16.4).
// Finders spend points on campus-sponsored rewards (cafeteria vouchers,
// printing credits). Balance and stock are checked and changed in one
// transaction, so two clicks can never spend the same points twice.
const crypto = require("crypto");
const rewardModel = require("../reward.model");
const governance = require("../../governance");
const { transaction } = require("../../../shared/database");
const { badRequest, conflict, notFound } = require("../../../shared/errors");

const VOUCHER_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I

function voucherCode() {
    const bytes = crypto.randomBytes(8);
    const chars = Array.from(bytes, b => VOUCHER_ALPHABET[b % VOUCHER_ALPHABET.length]).join("");
    return `FI-${chars.slice(0, 4)}-${chars.slice(4)}`;
}

// IRedemption.listRewards()
async function listRewards() {
    return rewardModel.listRewardItems();
}

// IRedemption.redeem(userId, rewardId)
async function redeem(user, itemId) {
    return transaction(async client => {
        const item = await rewardModel.lockRewardItem(client, itemId);

        if (!item || !item.is_active) {
            throw notFound("Reward not found.");
        }

        if (item.stock < 1) {
            throw conflict("This reward is out of stock.");
        }

        const account = await rewardModel.lockUser(client, user.id);

        if (account.points < item.cost_points) {
            throw badRequest(`You need ${item.cost_points - account.points} more points for this reward.`);
        }

        await rewardModel.takeFromStock(client, itemId);
        const balance = await rewardModel.addPoints(client, {
            userId: user.id,
            points: -item.cost_points,
            reason: `Redeemed: ${item.name}`.slice(0, 200)
        });
        const redemption = await rewardModel.insertRedemption(client, {
            userId: user.id, itemId, points: item.cost_points, voucherCode: voucherCode()
        });

        await governance.audit.logAction({
            actorId: user.id,
            action: "reward.redeem",
            entityType: "reward_item",
            entityId: itemId,
            details: { points: item.cost_points }
        }, client);

        return { ...redemption, reward_name: item.name, balance };
    });
}

async function myRedemptions(userId) {
    return rewardModel.redemptionsOf(userId);
}

module.exports = {
    listRewards,
    redeem,
    myRedemptions
};
