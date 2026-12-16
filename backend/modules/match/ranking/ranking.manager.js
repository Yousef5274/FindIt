// Ranking Manager - implements IRanking (FR 11.3, 8.1, 8.2).
// Owners see their top 5 matches with a confidence and a "why matched" text.
// 75+ = strong match: the owner is alerted at once (FR 8.1).
// 50-75 = possible match: shown in the app only (FR 8.2).
const rankingModel = require("./ranking.model");
const candidateModel = require("../candidate/candidate.model");
const message = require("../../message");
const governance = require("../../governance");
const { forbidden, notFound } = require("../../../shared/errors");

const STRONG = 75;
const TOP = 5;

const level = score => (score >= STRONG ? "strong" : "possible");

// FR 8.1: one alert per strong match.
async function alertOwner(match, lostReport) {
    if (match.status !== "suggested" || match.notified_at || Number(match.similarity_score) < STRONG) {
        return false;
    }

    await message.notification.notify(lostReport.user_id, {
        title: "We may have found your item",
        message: `A found item matches your lost "${lostReport.item_name}" (${Math.round(match.similarity_score)}% match). Open it to check and claim it.`,
        type: "match_strong",
        reportId: lostReport.id,
        urgent: true
    });

    await candidateModel.markNotified(match.id);
    return true;
}

// IRanking.topMatches(reportId, n)
//   owner of a lost report -> found items (cards)
//   security staff         -> for a found item: the lost reports that match it (FR 14.3)
async function topMatches(user, reportId, n = TOP) {
    const report = await rankingModel.findReportOwner(reportId);

    if (!report) {
        throw notFound("Report not found.");
    }

    const staff = governance.roles.hasRole(user, "guard");

    if (report.report_type === "lost") {
        if (report.user_id !== user.id && !staff) {
            throw forbidden("You can only see the matches of your own reports.");
        }

        const rows = await rankingModel.matchesForLost(reportId, n);
        return rows.map(row => ({ ...row, level: level(row.score) }));
    }

    if (!staff) {
        throw forbidden("Only security staff can see who may own a found item.");
    }

    const rows = await rankingModel.matchesForFound(reportId, n);
    return rows.map(row => ({ ...row, level: level(row.score) }));
}

// IRanking.whyMatched(matchId)
async function whyMatched(user, matchId) {
    const match = await rankingModel.findMatch(matchId);

    if (!match) {
        throw notFound("Match not found.");
    }

    if (match.owner_id !== user.id && !governance.roles.hasRole(user, "guard")) {
        throw forbidden("This is not your match.");
    }

    const { owner_id: _owner, ...rest } = match;
    return { ...rest, level: level(match.score) };
}

module.exports = {
    STRONG,
    alertOwner,
    topMatches,
    whyMatched
};
