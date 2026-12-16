// Candidate Model: reports to compare and the stored matches.
const { query } = require("../../../shared/database");

const MATCH_COLUMNS = `
    id, user_id, report_type, item_name, category, color, brand, description, campus,
    location, building, event_date, event_time_from, event_time_to, status, is_active,
    created_at`;

async function findReport(reportId) {
    const result = await query(`SELECT ${MATCH_COLUMNS} FROM reports WHERE id = $1`, [reportId]);
    return result.rows[0] || null;
}

// FR 11.1: open reports of the other type on the same campus, from another
// user; a found item must be found on or after the day of the loss.
async function findCandidates(report) {
    const lost = report.report_type === "lost";

    const result = await query(
        `SELECT ${MATCH_COLUMNS}
         FROM reports
         WHERE is_active = TRUE
           AND status IN ('open', 'matched')
           AND report_type = $1
           AND campus = $2
           AND user_id <> $3
           AND created_at > now() - interval '60 days'
           AND (${lost ? "event_date >= $4" : "event_date <= $4"})`,
        [lost ? "found" : "lost", report.campus, report.user_id, report.event_date]
    );

    return result.rows;
}

// Saves or refreshes a match. Decided matches keep their status.
async function upsertMatch(lostId, foundId, score) {
    const result = await query(
        `INSERT INTO ai_matches (lost_report_id, found_report_id, similarity_score, match_details, explanation)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (lost_report_id, found_report_id) DO UPDATE
         SET similarity_score = EXCLUDED.similarity_score,
             match_details = EXCLUDED.match_details,
             explanation = EXCLUDED.explanation
         RETURNING id, status, similarity_score, notified_at`,
        [lostId, foundId, score.total, JSON.stringify(score.details), score.explanation]
    );

    return result.rows[0];
}

// A pair that no longer scores high enough stops being suggested.
async function dropSuggestion(lostId, foundId) {
    await query(
        "DELETE FROM ai_matches WHERE lost_report_id = $1 AND found_report_id = $2 AND status = 'suggested'",
        [lostId, foundId]
    );
}

async function markNotified(matchId) {
    await query("UPDATE ai_matches SET notified_at = now() WHERE id = $1", [matchId]);
}

// FR 11.4: open reports from the last `days` days that are still waiting.
async function openLostReports(days) {
    const result = await query(
        `SELECT id FROM reports
         WHERE is_active = TRUE AND report_type = 'lost' AND status IN ('open', 'matched')
           AND created_at > now() - make_interval(days => $1)
         ORDER BY created_at DESC`,
        [days]
    );

    return result.rows.map(row => row.id);
}

module.exports = {
    findReport,
    findCandidates,
    upsertMatch,
    dropSuggestion,
    markNotified,
    openLostReports
};
