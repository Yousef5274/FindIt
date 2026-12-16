// Candidate Manager - implements ICandidates (FR 11.1, 11.4).
// Runs whenever a report is created, edited, re-opened or gets new photos /
// OCR text (FR 4.4), and every hour for open reports (FR 11.4).
const candidateModel = require("./candidate.model");
const scoreManager = require("../score/score.manager");
const rankingManager = require("../ranking/ranking.manager");
const image = require("../../image");

const MIN_SCORE = 50;       // below this a pair is not suggested (FR 8.2)
const REMATCH_DAYS = 30;    // FR 11.4

// FR 11.1: a found item must be found after the loss (same day: compare the time windows).
function foundAfterLoss(lost, found) {
    const at = (report, time, fallback) => {
        const day = new Date(report.event_date);
        const [h, m] = (time || fallback).split(":").map(Number);
        return Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
    };

    return at(found, found.event_time_to, "23:59") >= at(lost, lost.event_time_from, "00:00");
}

function groupPhotos(rows) {
    const byReport = {};
    for (const row of rows) {
        (byReport[row.report_id] ||= []).push(row);
    }
    return byReport;
}

// ICandidates.startMatching(reportId) -> the matches saved for this report
async function startMatching(reportId) {
    const report = await candidateModel.findReport(reportId);

    if (!report || !report.is_active || !["open", "matched"].includes(report.status)) {
        return [];
    }

    const candidates = (await candidateModel.findCandidates(report)).filter(other =>
        report.report_type === "lost" ? foundAfterLoss(report, other) : foundAfterLoss(other, report)
    );

    if (!candidates.length) {
        return [];
    }

    const weights = await scoreManager.weights();
    const photos = groupPhotos(await image.photoCheck.listForMatching([report.id, ...candidates.map(c => c.id)]));
    const saved = [];

    for (const other of candidates) {
        const [lost, found] = report.report_type === "lost" ? [report, other] : [other, report];
        const score = scoreManager.scorePair(lost, found, {
            lostPhotos: photos[lost.id] || [],
            foundPhotos: photos[found.id] || [],
            weights
        });

        if (score.total < MIN_SCORE) {
            await candidateModel.dropSuggestion(lost.id, found.id);
            continue;
        }

        const match = await candidateModel.upsertMatch(lost.id, found.id, score);
        saved.push(match);

        // FR 8.1: tell the probable owner at once when the score is 75 or more
        await rankingManager.alertOwner(match, lost);
    }

    return saved;
}

// ICandidates.rematchOpen(days) - FR 11.4: compare open reports again
// (new reports, new photos, tuned weights). Returns the number of reports checked.
async function rematchOpen(days = REMATCH_DAYS) {
    const ids = await candidateModel.openLostReports(days);

    for (const id of ids) {
        await startMatching(id);
    }

    return ids.length;
}

module.exports = {
    MIN_SCORE,
    startMatching,
    rematchOpen
};
