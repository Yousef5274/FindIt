// Feedback Model: the owner's decision on a match.
const { query } = require("../../../shared/database");

async function decide(matchId, status) {
    const result = await query(
        `UPDATE ai_matches SET status = $2, decided_at = now()
         WHERE id = $1 AND status = 'suggested'
         RETURNING id, lost_report_id, found_report_id, similarity_score::float AS score, match_details, status, decided_at`,
        [matchId, status]
    );

    return result.rows[0] || null;
}

async function markLostReportMatched(lostReportId) {
    await query(
        "UPDATE reports SET status = 'matched' WHERE id = $1 AND status = 'open'",
        [lostReportId]
    );
}

module.exports = {
    decide,
    markLostReportMatched
};
