// Attribute Manager - implements IAttributes (FR 9.3).
// Suggests the colour (from the photo), and the brand and category (from the
// text on the item, read by OCR) for the user to confirm on the report form.
const fs = require("fs");
const processing = require("../image.processing");
const ocr = require("../ocr/ocr.manager");
const { badRequest } = require("../../../shared/errors");

// brand -> the category it usually means
const BRANDS = {
    apple: "Electronics", iphone: "Electronics", samsung: "Electronics", galaxy: "Electronics",
    sony: "Electronics", huawei: "Electronics", xiaomi: "Electronics", oppo: "Electronics",
    realme: "Electronics", lenovo: "Electronics", dell: "Electronics", hp: "Electronics",
    asus: "Electronics", acer: "Electronics", jbl: "Electronics", anker: "Electronics",
    beats: "Electronics", casio: "Electronics", logitech: "Electronics", canon: "Electronics",
    nike: "Bags", adidas: "Bags", puma: "Bags", "north face": "Bags", samsonite: "Bags",
    "ray-ban": "Accessories", rolex: "Accessories", "michael kors": "Wallets & Purses",
    parker: "Books & Stationery", pilot: "Books & Stationery", moleskine: "Books & Stationery"
};

const ID_WORDS = /\b(national id|identity|student id|id card|university|faculty|passport|licen[cs]e|بطاقة|جامعة|رقم قومي)\b/i;

function brandFromText(text) {
    if (!text) return null;

    const lower = text.toLowerCase();
    const found = Object.keys(BRANDS).find(brand => new RegExp(`\\b${brand.replace("-", "\\-")}\\b`).test(lower));

    return found ? found.replace(/\b\w/g, c => c.toUpperCase()).replace("Iphone", "Apple").replace("Galaxy", "Samsung") : null;
}

function categoryFromText(text, brand) {
    if (text && ID_WORDS.test(text)) return "ID & Cards";
    if (brand) return BRANDS[brand.toLowerCase()] || null;
    return null;
}

// IAttributes.suggestAttributes(photo) - for one uploaded file (from multer).
// Returns { quality, color, brand, category }. The upload is deleted afterwards.
async function suggestAttributes(file) {
    if (!file) {
        throw badRequest("Please select a photo.");
    }

    try {
        const quality = await processing.checkQuality(file.path).catch(() => ({ ok: false, note: "This file could not be read as a photo." }));
        const result = { quality, color: null, brand: null, category: null };

        if (!quality.ok) {
            return result;
        }

        const clean = await processing.cleanAndCrop(file.path);
        result.color = processing.colorName(await processing.dominantColor(clean));

        if (ocr.enabled()) {
            const text = await ocr.extractText(file.path).catch(() => "");
            result.brand = brandFromText(text);
            result.category = categoryFromText(text, result.brand);
        }

        return result;
    } finally {
        await fs.promises.unlink(file.path).catch(() => {});
    }
}

// IAttributes.confirm(photo, attrs) - the user accepts or edits the suggestions.
// The report form is the confirmation: whatever the user submits is stored on
// the report; this only normalises the values they confirmed.
function confirm(attrs = {}) {
    const clean = value => (typeof value === "string" && value.trim() ? value.trim() : null);

    return {
        category: clean(attrs.category),
        color: clean(attrs.color),
        brand: clean(attrs.brand)
    };
}

module.exports = {
    suggestAttributes,
    confirm,
    brandFromText,
    categoryFromText
};
