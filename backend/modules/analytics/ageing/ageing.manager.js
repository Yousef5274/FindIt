// Ageing Manager - implements IAgeing (FR 18.3).
// Unclaimed found items aged 0-7, 8-30 and over 30 days.
const analyticsModel = require("../analytics.model");

// IAgeing.unclaimedAgeing()
async function unclaimedAgeing() {
    const buckets = await analyticsModel.ageing();
    return { buckets, total: buckets.reduce((sum, b) => sum + b.items, 0) };
}

// IAgeing.oldestItems(n)
async function oldestItems(params = {}) {
    const n = Math.min(Math.max(parseInt(params.n, 10) || 10, 1), 50);
    return analyticsModel.oldestItems(n);
}

module.exports = {
    unclaimedAgeing,
    oldestItems
};
