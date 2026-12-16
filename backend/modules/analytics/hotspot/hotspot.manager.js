// Hotspot Manager - implements IHotspot (FR 18.2).
// A heatmap of losses by building and hour of the day.
const analyticsModel = require("../analytics.model");
const { readRange } = require("../analytics.range");

// IHotspot.heatmap(from, to) -> { buildings, hours: 0..23, cells: [{ building, hour, losses }], max }
async function heatmap(params = {}) {
    const range = readRange(params);
    const cells = await analyticsModel.heatmap(range.fromText, range.toText);
    const buildings = [...new Set(cells.map(cell => cell.building))].sort();

    return {
        from: range.fromText,
        to: range.toText,
        buildings,
        hours: Array.from({ length: 24 }, (_, hour) => hour),
        cells,
        max: cells.reduce((max, cell) => Math.max(max, cell.losses), 0)
    };
}

// IHotspot.topPlaces(n)
async function topPlaces(params = {}) {
    const range = readRange(params);
    const n = Math.min(Math.max(parseInt(params.n, 10) || 5, 1), 20);

    return {
        from: range.fromText,
        to: range.toText,
        places: await analyticsModel.topPlaces(range.fromText, range.toText, n)
    };
}

module.exports = {
    heatmap,
    topPlaces
};
