// Score Model: the weight of each similarity factor (FR 11.2, tuned by FR 11.5).
const { query } = require("../../../shared/database");

async function loadWeights() {
    const result = await query("SELECT factor, weight FROM match_weights");
    return Object.fromEntries(result.rows.map(row => [row.factor, Number(row.weight)]));
}

async function saveWeights(weights) {
    for (const [factor, weight] of Object.entries(weights)) {
        await query(
            "UPDATE match_weights SET weight = $2, updated_at = now() WHERE factor = $1",
            [factor, weight.toFixed(3)]
        );
    }
}

async function findExplanation(matchId) {
    const result = await query(
        "SELECT id, lost_report_id, found_report_id, similarity_score, match_details, explanation FROM ai_matches WHERE id = $1",
        [matchId]
    );

    return result.rows[0] || null;
}

module.exports = {
    loadWeights,
    saveWeights,
    findExplanation
};
