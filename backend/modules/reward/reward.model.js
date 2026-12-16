// Reward Model: points ledger, badges, reward items and redemptions (FR 16).
// Shared by the four Reward components; `db` is the pool or a transaction client.
const { pool } = require("../../shared/database");

// A verified return = a positive ledger entry for a returned item.
const RETURN_ROW = "points > 0 AND (claim_id IS NOT NULL OR reason LIKE 'Verified return%')";

// ---- points ----
async function addPoints(db, { userId, points, reason, reportId, claimId }) {
    await db.query(
        `INSERT INTO rewards (user_id, points, reason, related_report_id, claim_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [userId, points, reason, reportId || null, claimId || null]
    );

    const result = await db.query(
        "UPDATE users SET points = points + $2 WHERE id = $1 RETURNING points",
        [userId, points]
    );

    return result.rows[0].points;
}

async function alreadyRewarded(db, claimId) {
    const result = await db.query("SELECT 1 FROM rewards WHERE claim_id = $1 AND points > 0", [claimId]);
    return result.rows.length > 0;
}

async function balance(userId) {
    const result = await pool.query(
        `SELECT points,
                (SELECT COUNT(*)::int FROM rewards WHERE user_id = $1 AND ${RETURN_ROW}) AS returns
         FROM users WHERE id = $1`,
        [userId]
    );

    return result.rows[0] || null;
}

async function history(userId) {
    const result = await pool.query(
        `SELECT id, points, reason, created_at FROM rewards
         WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
        [userId]
    );

    return result.rows;
}

// ---- badges ----
async function countReturns(db, userId) {
    const result = await db.query(`SELECT COUNT(*)::int AS count FROM rewards WHERE user_id = $1 AND ${RETURN_ROW}`, [userId]);
    return result.rows[0].count;
}

async function grantEarnedBadges(db, userId, returns) {
    const result = await db.query(
        `INSERT INTO user_badges (user_id, badge_id)
         SELECT $1, id FROM badges WHERE returns_required IS NOT NULL AND returns_required <= $2
         ON CONFLICT (user_id, badge_id) DO NOTHING
         RETURNING badge_id`,
        [userId, returns]
    );

    if (!result.rows.length) return [];

    const names = await db.query(
        "SELECT name, description FROM badges WHERE id = ANY($1::uuid[])",
        [result.rows.map(row => row.badge_id)]
    );

    return names.rows;
}

async function badgesOf(userId) {
    const result = await pool.query(
        `SELECT b.name, b.description, b.icon, b.returns_required, ub.earned_at
         FROM user_badges ub JOIN badges b ON b.id = ub.badge_id
         WHERE ub.user_id = $1
         ORDER BY b.returns_required NULLS LAST, ub.earned_at`,
        [userId]
    );

    return result.rows;
}

async function allBadges() {
    const result = await pool.query(
        "SELECT name, description, icon, returns_required FROM badges ORDER BY returns_required NULLS LAST, name"
    );

    return result.rows;
}

// ---- leaderboard ----
// Points earned (not spent) in [from, to), by first name and faculty only (FR 16.3).
async function leaderboard(from, to, limit) {
    const result = await pool.query(
        `SELECT u.id,
                COALESCE(u.display_name, split_part(u.full_name, ' ', 1)) AS first_name,
                u.faculty,
                SUM(r.points)::int AS points,
                COUNT(*) FILTER (WHERE r.claim_id IS NOT NULL OR r.reason LIKE 'Verified return%')::int AS returns,
                RANK() OVER (ORDER BY SUM(r.points) DESC) AS rank
         FROM rewards r
         JOIN users u ON u.id = r.user_id
         WHERE r.points > 0 AND r.created_at >= $1 AND r.created_at < $2
           AND u.is_active = TRUE AND u.role = 'student'
         GROUP BY u.id
         ORDER BY points DESC, first_name
         LIMIT $3`,
        [from, to, limit]
    );

    return result.rows;
}

// ---- redemption ----
async function listRewardItems() {
    const result = await pool.query(
        `SELECT id, name, description, cost_points, stock
         FROM reward_items WHERE is_active = TRUE
         ORDER BY cost_points`
    );

    return result.rows;
}

async function lockUser(db, userId) {
    const result = await db.query("SELECT id, points FROM users WHERE id = $1 FOR UPDATE", [userId]);
    return result.rows[0] || null;
}

async function lockRewardItem(db, itemId) {
    const result = await db.query(
        "SELECT id, name, cost_points, stock, is_active FROM reward_items WHERE id = $1 FOR UPDATE",
        [itemId]
    );

    return result.rows[0] || null;
}

async function takeFromStock(db, itemId) {
    await db.query("UPDATE reward_items SET stock = stock - 1 WHERE id = $1", [itemId]);
}

async function insertRedemption(db, { userId, itemId, points, voucherCode }) {
    const result = await db.query(
        `INSERT INTO redemptions (user_id, reward_item_id, points_spent, voucher_code)
         VALUES ($1, $2, $3, $4)
         RETURNING id, voucher_code, points_spent, created_at`,
        [userId, itemId, points, voucherCode]
    );

    return result.rows[0];
}

async function redemptionsOf(userId) {
    const result = await pool.query(
        `SELECT d.id, d.voucher_code, d.points_spent, d.created_at, i.name AS reward_name
         FROM redemptions d JOIN reward_items i ON i.id = d.reward_item_id
         WHERE d.user_id = $1
         ORDER BY d.created_at DESC`,
        [userId]
    );

    return result.rows;
}

module.exports = {
    addPoints,
    alreadyRewarded,
    balance,
    history,
    countReturns,
    grantEarnedBadges,
    badgesOf,
    allBadges,
    leaderboard,
    listRewardItems,
    lockUser,
    lockRewardItem,
    takeFromStock,
    insertRedemption,
    redemptionsOf
};
