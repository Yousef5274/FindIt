// Reads a date range from query parameters (YYYY-MM-DD). Default: the last 180 days.
const { badRequest } = require("../../shared/errors");

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function readRange(params = {}, defaultDays = 180) {
    const to = params.to ? new Date(`${params.to}T00:00:00Z`) : new Date(Date.now() + 86400000);
    const from = params.from ? new Date(`${params.from}T00:00:00Z`) : new Date(to.getTime() - defaultDays * 86400000);

    for (const [name, value] of [["from", params.from], ["to", params.to]]) {
        if (value && (!DATE.test(value) || Number.isNaN(Date.parse(value)))) {
            throw badRequest(`${name} must use the YYYY-MM-DD format.`);
        }
    }

    if (from >= to) {
        throw badRequest("from must be before to.");
    }

    return { from, to, fromText: from.toISOString().slice(0, 10), toText: to.toISOString().slice(0, 10) };
}

module.exports = {
    readRange
};
