// Closure Manager - implements IClosure (FR 13.4, 13.5, 16.1).
//   13.4 both QR tokens scanned -> the item is Recovered, the case closes,
//        the finder earns points (16.1), the chat closes (archived 7 days later)
//   13.5 handovers not completed within 48 hours are cancelled and the item
//        goes back to the matching pool
const closureModel = require("./closure.model");
const handoverModel = require("../handover.model");
const message = require("../../message");
const reward = require("../../reward");
const governance = require("../../governance");
const { transaction } = require("../../../shared/database");

const match = () => require("../../match"); // lazy: Match is loaded after Claim in some paths

// IClosure.completeHandover(claimId) - inside the scan's transaction.
async function completeHandover(handover, actor, client) {
    const staff = governance.roles.hasRole(actor, "guard");

    await closureModel.completeHandover(client, handover.id);
    await closureModel.completeClaim(client, handover.claim_id);
    await closureModel.markRecovered(client, handover.report_id, handover.owner_id);
    await closureModel.releaseDeskItem(client, handover.report_id, handover.owner_id, staff ? actor.id : null, staff);
    await closureModel.cancelOtherClaims(client, handover.report_id, handover.claim_id);
    await message.chat.closeForClaim(handover.claim_id, client);

    const finder = await closureModel.finderInfo(client, handover.report_id);
    let points = null;

    if (finder.role === "student" && finder.user_id !== handover.owner_id) {
        points = await reward.points.awardPoints(finder.user_id, {
            claimId: handover.claim_id,
            reportId: handover.report_id,
            itemName: finder.item_name,
            highValue: finder.is_high_value
        }, client);
    }

    await governance.audit.logAction({
        actorId: actor.id,
        action: "handover.complete",
        entityType: "handover",
        entityId: handover.id,
        details: { claimId: handover.claim_id, points: points?.points || 0 }
    }, client);

    return { points };
}

// Notifications once the closing transaction has committed.
async function afterCompletion({ ownerId, itemName, reportId }) {
    await message.notification.notify(ownerId, {
        title: "Item recovered",
        message: `"${itemName}" is back with you. Your case is closed - thank you for using FindIt!`,
        type: "handover_complete",
        reportId
    });
}

// IClosure.cancelExpired(hours) - FR 13.5 (job).
async function cancelExpired() {
    const ids = await handoverModel.expiredPending();
    let cancelled = 0;

    for (const id of ids) {
        const expired = await transaction(async client => {
            const handover = await closureModel.expireHandover(client, id);

            if (!handover) return null;

            await closureModel.cancelClaim(client, handover.claim_id);
            const report = await closureModel.backToPool(client, handover.report_id);
            await message.chat.closeForClaim(handover.claim_id, client);
            await governance.audit.logAction({ action: "handover.expire", entityType: "handover", entityId: id }, client);

            return { ...handover, itemName: report?.item_name || "the item" };
        });

        if (!expired) continue;
        cancelled++;

        for (const userId of [expired.owner_id, expired.finder_id].filter(Boolean)) {
            await message.notification.notify(userId, {
                title: "Handover cancelled",
                message: `The handover of "${expired.itemName}" was not completed within 48 hours, so it was cancelled.`,
                type: "handover_expired",
                reportId: expired.report_id
            });
        }

        await match().candidate.startMatching(expired.report_id).catch(() => {});
    }

    return cancelled;
}

module.exports = {
    completeHandover,
    afterCompletion,
    cancelExpired
};
