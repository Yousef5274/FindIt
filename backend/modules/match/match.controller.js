// Match Controller: HTTP endpoints for IRanking and IFeedback.
const rankingManager = require("./ranking/ranking.manager");
const feedbackManager = require("./feedback/feedback.manager");

async function reportMatches(req, res) {
    const matches = await rankingManager.topMatches(req.user, req.params.id);

    res.status(200).json({
        success: true,
        count: matches.length,
        matches
    });
}

async function whyMatched(req, res) {
    res.status(200).json({
        success: true,
        match: await rankingManager.whyMatched(req.user, req.params.id)
    });
}

async function confirm(req, res) {
    res.status(200).json({
        success: true,
        message: "Great! Now answer one question to claim it.",
        match: await feedbackManager.confirmMatch(req.user, req.params.id)
    });
}

async function reject(req, res) {
    res.status(200).json({
        success: true,
        message: "Thanks - we won't show you this item again.",
        match: await feedbackManager.rejectMatch(req.user, req.params.id)
    });
}

module.exports = {
    reportMatches,
    whyMatched,
    confirm,
    reject
};
