// Score Manager - implements IScore (internal to the Match Service) (FR 11.2, 11.3).
// A match score (0-100) combines five similarities, each 0..1:
//   visual      photo fingerprints + main colour            (needs photos on both)
//   text        item name and description words
//   place_time  same building / area, and how soon after the loss it was found
//   ocr         a serial number read from a photo appears on the other side
//   attributes  category, colour and brand
// A factor that can't be measured (no photos, no OCR text) is left out and the
// other weights count for more: matching falls back to text only (NFR 2).
const scoreModel = require("./score.model");
const image = require("../../image");
const { similarity, codes, words } = require("../../../shared/text");

const DEFAULT_WEIGHTS = { visual: 0.3, text: 0.25, place_time: 0.2, ocr: 0.15, attributes: 0.1 };
const DIFFERENT_CATEGORY_PENALTY = 0.5;

async function weights() {
    const stored = await scoreModel.loadWeights();
    return Object.keys(stored).length ? stored : DEFAULT_WEIGHTS;
}

const lower = value => (value ? String(value).trim().toLowerCase() : "");

function sameWords(a, b) {
    const left = new Set(words(a));
    return words(b).some(word => left.has(word));
}

function textScore(lost, found) {
    const full = r => [r.item_name, r.brand, r.color, r.description].filter(Boolean).join(" ");
    return 0.5 * similarity(lost.item_name, found.item_name) + 0.5 * similarity(full(lost), full(found));
}

function attributeScore(lost, found) {
    let earned = 0;
    let possible = 0.5;

    if (lost.category === found.category) earned += 0.5;

    if (lost.color && found.color) {
        possible += 0.25;
        if (lower(lost.color) === lower(found.color)) earned += 0.25;
        else if (sameWords(lost.color, found.color)) earned += 0.15;
    }

    if (lost.brand && found.brand) {
        possible += 0.25;
        if (lower(lost.brand) === lower(found.brand)) earned += 0.25;
    }

    return earned / possible;
}

function dayDifference(lost, found) {
    return Math.round((new Date(found.event_date) - new Date(lost.event_date)) / 86400000);
}

function placeTimeScore(lost, found) {
    let place = 0.1;

    if (lost.building && found.building && lower(lost.building) === lower(found.building)) place = 1;
    else if (lower(lost.location) === lower(found.location)) place = 0.9;
    else if (sameWords(`${lost.location} ${lost.building || ""}`, `${found.location} ${found.building || ""}`)) place = 0.6;

    const days = dayDifference(lost, found);
    const time = days <= 1 ? 1 : days <= 3 ? 0.8 : days <= 7 ? 0.5 : days <= 14 ? 0.3 : 0.1;

    return 0.6 * place + 0.4 * time;
}

function visualScore(lostPhotos, foundPhotos) {
    let best = null;

    for (const a of lostPhotos) {
        for (const b of foundPhotos) {
            const shape = image.compare.fingerprints(a.phash, b.phash);
            if (shape === null) continue;

            // fingerprints of unrelated photos sit around 0.5: rescale 0.5..1 to 0..1
            const shapeScore = Math.max(0, (shape - 0.5) * 2);
            const colour = image.compare.colors(a.dominant_color, b.dominant_color) ?? shapeScore;
            const score = 0.7 * shapeScore + 0.3 * colour;

            best = best === null ? score : Math.max(best, score);
        }
    }

    return best;
}

function ocrScore(lost, found, lostPhotos, foundPhotos) {
    const foundCodes = codes(foundPhotos.map(p => p.ocr_text).join(" "));
    const lostCodes = codes([lost.description, lost.item_name, ...lostPhotos.map(p => p.ocr_text)].join(" "));

    if (!foundCodes.length || !lostCodes.length) return null;

    return foundCodes.some(code => lostCodes.includes(code)) ? 1 : 0;
}

function explain(lost, found, factors) {
    const reasons = [];

    if (factors.ocr === 1) reasons.push("A serial number on the photo matches yours");
    if (lost.category === found.category) reasons.push(`Same category (${found.category})`);
    if (lost.brand && found.brand && lower(lost.brand) === lower(found.brand)) reasons.push("Same brand as your item");
    if (lost.color && found.color && sameWords(lost.color, found.color)) reasons.push("Similar colour");
    if (factors.visual !== null && factors.visual >= 0.6) reasons.push(`Photos look alike (${Math.round(factors.visual * 100)}%)`);
    if (lost.building && found.building && lower(lost.building) === lower(found.building)) reasons.push(`Found in the same building (${found.building})`);
    else if (factors.place_time >= 0.6) reasons.push("Found near where you lost it");

    const days = dayDifference(lost, found);
    reasons.push(days <= 0 ? "Found the same day you lost it" : `Found ${days} day${days === 1 ? "" : "s"} after you lost it`);

    if (factors.text >= 0.3) reasons.push("Similar name and description");

    return reasons.join(" · ");
}

// IScore.scorePair(lost, found) -> { total, details: { factors, weights }, explanation }
function scorePair(lost, found, { lostPhotos = [], foundPhotos = [], weights: w = DEFAULT_WEIGHTS } = {}) {
    const factors = {
        visual: visualScore(lostPhotos, foundPhotos),
        text: textScore(lost, found),
        place_time: placeTimeScore(lost, found),
        ocr: ocrScore(lost, found, lostPhotos, foundPhotos),
        attributes: attributeScore(lost, found)
    };

    let sum = 0;
    let weightUsed = 0;

    for (const [factor, value] of Object.entries(factors)) {
        if (value === null) continue;
        sum += value * (w[factor] ?? 0);
        weightUsed += w[factor] ?? 0;
    }

    let total = weightUsed ? (sum / weightUsed) * 100 : 0;

    if (lost.category !== found.category) total *= DIFFERENT_CATEGORY_PENALTY;
    if (factors.ocr === 1) total = Math.max(total, 90); // a matching serial number is near-proof

    const rounded = Object.fromEntries(Object.entries(factors).map(([k, v]) => [k, v === null ? null : Math.round(v * 1000) / 1000]));

    return {
        total: Math.round(Math.min(100, total) * 100) / 100,
        details: { factors: rounded, weights: w },
        explanation: explain(lost, found, factors)
    };
}

// IScore.explain(matchId) - the stored "why matched" text.
async function explainMatch(matchId) {
    return scoreModel.findExplanation(matchId);
}

module.exports = {
    DEFAULT_WEIGHTS,
    weights,
    scorePair,
    explain: explainMatch
};
