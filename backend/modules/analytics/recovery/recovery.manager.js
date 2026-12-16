// Recovery Manager - implements IRecovery (FR 18.1).
// Recovery rate (recovered / reported lost items) and the median time from
// report to recovery, per week and per semester.
const analyticsModel = require("../analytics.model");
const { readRange } = require("../analytics.range");
const { badRequest } = require("../../../shared/errors");

// IRecovery.recoveryRate(week) - params: { period: week|semester, from, to }
async function recoveryRate(params = {}) {
    const period = params.period || "week";

    if (!["week", "semester"].includes(period)) {
        throw badRequest("period must be week or semester.");
    }

    const range = readRange(params, period === "semester" ? 730 : 120);

    return {
        period,
        from: range.fromText,
        to: range.toText,
        totals: await analyticsModel.totals(range.from, range.to),
        rows: await analyticsModel.recoveryByPeriod(period, range.from, range.to)
    };
}

// IRecovery.medianRecoveryTime(semester)
async function medianRecoveryTime(params = {}) {
    const range = readRange(params, 730);
    const totals = await analyticsModel.totals(range.from, range.to);
    return { from: range.fromText, to: range.toText, medianHours: totals.median_hours };
}

async function summary() {
    return analyticsModel.summary();
}

module.exports = {
    recoveryRate,
    medianRecoveryTime,
    summary
};
