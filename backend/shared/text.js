// Text helpers shared by the Match and Claim services.
// Works for English and Arabic: words are runs of letters / digits.

const STOP_WORDS = new Set([
    "a", "an", "the", "and", "or", "of", "in", "on", "at", "to", "for", "with", "near",
    "my", "it", "its", "is", "was", "were", "be", "i", "lost", "found", "left", "from",
    "this", "that", "has", "have", "had", "by", "inside", "small", "big", "some",
    "في", "من", "على", "الى", "إلى", "مع", "عن", "و", "هذا", "هذه"
]);

// Arabic letter variants that mean the same thing.
function normaliseArabic(text) {
    return text
        .replace(/[إأآا]/g, "ا")
        .replace(/ى/g, "ي")
        .replace(/ة/g, "ه")
        .replace(/[ً-ْ]/g, ""); // harakat
}

function words(text) {
    if (!text) return [];

    return normaliseArabic(String(text).toLowerCase())
        .split(/[^\p{L}\p{N}]+/u)
        .filter(word => word.length > 1 && !STOP_WORDS.has(word))
        .map(word => (word.length > 4 && word.endsWith("s") ? word.slice(0, -1) : word));
}

// Dice coefficient of the two word sets: 0 (nothing shared) .. 1 (same words).
function similarity(a, b) {
    const left = new Set(words(a));
    const right = new Set(words(b));

    if (!left.size || !right.size) return 0;

    let shared = 0;
    for (const word of left) {
        if (right.has(word)) shared++;
    }

    return (2 * shared) / (left.size + right.size);
}

// How much of `needle` is covered by `haystack` (0..1). Better than Dice when
// one text is short (an answer) and the other long (a description).
function coverage(needle, haystack) {
    const want = new Set(words(needle));
    const have = new Set(words(haystack));

    if (!want.size || !have.size) return 0;

    let found = 0;
    for (const word of want) {
        if (have.has(word)) found++;
    }

    return found / want.size;
}

// Serial-number-like tokens: 5+ characters that mix letters and digits, or 6+ digits.
function codes(text) {
    if (!text) return [];

    const tokens = String(text).toUpperCase().match(/[A-Z0-9-]{5,}/g) || [];

    return [...new Set(tokens
        .map(token => token.replace(/-/g, ""))
        .filter(token => (/\d/.test(token) && /[A-Z]/.test(token)) || /^\d{6,}$/.test(token)))];
}

// FR 10.4: never show a full ID number - keep at most the last 3 digits.
function maskIdNumbers(text) {
    if (!text) return text;

    return String(text).replace(/\d{4,}/g, digits => "*".repeat(digits.length - 3) + digits.slice(-3));
}

module.exports = {
    words,
    similarity,
    coverage,
    codes,
    maskIdNumbers
};
