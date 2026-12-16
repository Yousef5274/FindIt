// Image processing used by the Image Service components (sharp / libvips).
// Pure functions on files and buffers: no database here.
const sharp = require("sharp");

sharp.cache(false); // don't keep files open (Windows locks them)

const MIN_SIDE = 200;          // px - smaller photos are too small to recognise anything
const MIN_BRIGHTNESS = 40;     // 0-255 mean of the grey image (FR 9.1 low light)
const MIN_SHARPNESS = 12;      // strongest-edge score (FR 9.1 blur): sharp photos ~60-180, blurred ~5-7
const MAX_SIDE = 1200;         // stored photos are resized to fit in 1200 x 1200

// Sharpness: the strongest edges in the photo (Laplacian). A sharp photo has some
// very strong edges even on a plain background; a blurry one has none. We use
// the 99.5th percentile of |Laplacian| so a large plain background doesn't count
// against a sharp object.
function edgeStrength(pixels, width, height) {
    const histogram = new Uint32Array(1021);
    let count = 0;

    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const i = y * width + x;
            const lap = Math.abs(pixels[i - 1] + pixels[i + 1] + pixels[i - width] + pixels[i + width] - 4 * pixels[i]);
            histogram[lap]++;
            count++;
        }
    }

    let seen = 0;
    const target = count * 0.995;

    for (let value = 0; value < histogram.length; value++) {
        seen += histogram[value];
        if (seen >= target) return value;
    }

    return 0;
}

// FR 9.1: is the photo usable? Returns { ok, note, brightness, sharpness }.
async function checkQuality(input) {
    const { width, height } = await sharp(input).rotate().metadata();

    if (!width || !height || Math.min(width, height) < MIN_SIDE) {
        return { ok: false, note: `The photo is too small (at least ${MIN_SIDE} x ${MIN_SIDE} pixels). Please retake it closer to the item.` };
    }

    const { data, info } = await sharp(input).rotate().greyscale()
        .resize(500, 500, { fit: "inside" })
        .raw()
        .toBuffer({ resolveWithObject: true });

    const brightness = data.reduce((sum, v) => sum + v, 0) / data.length;

    if (brightness < MIN_BRIGHTNESS) {
        return { ok: false, note: "The photo is too dark. Please retake it with more light.", brightness };
    }

    const sharpness = edgeStrength(data, info.width, info.height);

    if (sharpness < MIN_SHARPNESS) {
        return { ok: false, note: "The photo is blurry. Please hold the camera still and retake it.", brightness, sharpness };
    }

    return { ok: true, note: null, brightness: Math.round(brightness), sharpness: Math.round(sharpness * 10) / 10 };
}

// FR 9.4 + 9.2: turn the photo upright, drop all metadata (EXIF / GPS) and crop
// away the plain background around the main object. Returns a JPEG buffer.
async function cleanAndCrop(input) {
    const upright = await sharp(input).rotate().toBuffer({ resolveWithObject: true });
    let image = upright.data;

    try {
        const trimmed = await sharp(image).trim({ threshold: 30 }).toBuffer({ resolveWithObject: true });
        const kept = (trimmed.info.width * trimmed.info.height) / (upright.info.width * upright.info.height);

        // keep the crop only if it removed a border and still holds a real object
        if (kept >= 0.15 && kept < 0.98) {
            image = trimmed.data;
        }
    } catch {
        // nothing to trim (e.g. a uniform photo): keep it as it is
    }

    // sharp writes no metadata unless asked to, so EXIF / GPS are gone (FR 9.4)
    return sharp(image)
        .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 82, mozjpeg: true })
        .toBuffer();
}

// FR 10.1: the public version of a photo that may show ID fields or a face.
async function blur(buffer) {
    return sharp(buffer).blur(28).jpeg({ quality: 80 }).toBuffer();
}

// Visual fingerprint (difference hash, 64 bits as 16 hex characters).
async function fingerprint(buffer) {
    const pixels = await sharp(buffer).greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
    let bits = "";

    for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
            bits += pixels[row * 9 + col] < pixels[row * 9 + col + 1] ? "1" : "0";
        }
    }

    return BigInt(`0b${bits}`).toString(16).padStart(16, "0");
}

// 0..1, how alike two fingerprints are.
function fingerprintSimilarity(a, b) {
    if (!a || !b) return null;

    let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
    let distance = 0;

    while (x) {
        distance += Number(x & 1n);
        x >>= 1n;
    }

    return 1 - distance / 64;
}

async function dominantColor(buffer) {
    const { dominant } = await sharp(buffer).stats();
    return "#" + [dominant.r, dominant.g, dominant.b].map(v => v.toString(16).padStart(2, "0")).join("");
}

function hexToRgb(hex) {
    const value = parseInt(hex.slice(1), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

// A colour name a student would use, from a hex colour (FR 9.3).
function colorName(hex) {
    if (!hex) return null;

    const [r, g, b] = hexToRgb(hex).map(v => v / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const value = max;
    const saturation = max === 0 ? 0 : (max - min) / max;

    if (value < 0.2) return "Black";
    if (saturation < 0.15) {
        if (value > 0.85) return "White";
        if (value > 0.55) return "Silver";
        return "Grey";
    }

    let hue;
    if (max === r) hue = 60 * (((g - b) / (max - min)) % 6);
    else if (max === g) hue = 60 * ((b - r) / (max - min) + 2);
    else hue = 60 * ((r - g) / (max - min) + 4);
    if (hue < 0) hue += 360;

    if (hue < 15 || hue >= 345) return value < 0.45 ? "Dark red" : "Red";
    if (hue < 40) return value < 0.6 ? "Brown" : "Orange";
    if (hue < 65) return value < 0.6 ? "Brown" : (saturation < 0.5 ? "Beige" : "Yellow");
    if (hue < 170) return "Green";
    if (hue < 200) return "Turquoise";
    if (hue < 255) return value < 0.45 ? "Navy blue" : "Blue";
    if (hue < 290) return "Purple";
    return "Pink";
}

// 0..1, how alike two colours are (by distance in RGB).
function colorSimilarity(a, b) {
    if (!a || !b) return null;

    const [r1, g1, b1] = hexToRgb(a);
    const [r2, g2, b2] = hexToRgb(b);
    const distance = Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);

    return 1 - distance / 441.7;
}

module.exports = {
    checkQuality,
    cleanAndCrop,
    blur,
    fingerprint,
    fingerprintSimilarity,
    dominantColor,
    colorName,
    colorSimilarity
};
