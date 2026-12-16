// Feedback Manager - implements IFeedback (FR 11.5).
// "This is mine" / "Not mine". Every decision nudges the factor weights:
// factors that were high on a confirmed match gain weight, factors that were
// high on a rejected match lose weight (small steps, always summing to 1).
const feedbackModel = require("./feedback.model");
const rankingModel = require("../ranking/ranking.model");
const scoreManager = require("../score/score.manager");
const scoreModel = require("../score/score.model");
const governance = require("../../governance");
const { badRequest, forbidden, notFound } = require("../../../shared/errors");

const LEARNING_RATE = 0.02;
const MIN_WEIGHT = 0.05;
const MAX_WEIGHT = 0.6;

async function tuneWeights(factors, direction) {
    if (!factors) return null;

    const weights = { ...(await scoreManager.weights()) };

    for (const [factor, value] of Object.entries(factors)) {
        if (value === null || weights[factor] === undefined) continue;
        weights[factor] = Math.min(MAX_WEIGHT, Math.max(MIN_WEIGHT, weights[factor] + LEARNING_RATE * direction * (value - 0.5)));
    }

    const total = Object.values(weights).reduce((sum, w) => sum + w, 0);
    for (const factor of Object.keys(weights)) {
        weights[factor] = weights[factor] / total;
    }

    await scoreModel.saveWeights(weights);
    return weights;
}

async function decideMatch(user, matchId, accept) {
    const match = await rankingModel.findMatch(matchId);

    if (!match) {
        throw notFound("Match not found.");
    }

    if (match.owner_id !== user.id) {
        throw forbidden("Only the owner of the lost report can decide on this match.");
    }

    if (match.status !== "suggested") {
        throw badRequest(`You already ${match.status} this match.`);
    }

    const decided = await feedbackModel.decide(matchId, accept ? "accepted" : "rejected");

    if (!decided) {
        throw badRequest("This match was already decided.");
    }

    if (accept) {
        await feedbackModel.markLostReportMatched(match.lost_report_id);
    }

    await tuneWeights(match.match_details?.factors, accept ? 1 : -1);

    await governance.audit.logAction({
        actorId: user.id,
        action: accept ? "match.confirm" : "match.reject",
        entityType: "match",
        entityId: matchId,
        details: { score: match.score }
    });

    return decided;
}

// IFeedback.confirmMatch(matchId, ownerId) - "This is mine": next the owner claims the item (FR 12.1).
async function confirmMatch(user, matchId) {
    const match = await decideMatch(user, matchId, true);
    return { ...match, next: { claimReportId: match.found_report_id } };
}

// IFeedback.rejectMatch(matchId, ownerId) - the found item stays in the pool.
async function rejectMatch(user, matchId) {
    return decideMatch(user, matchId, false);
}

module.exports = {
    confirmMatch,
    rejectMatch,
    tuneWeights
};
