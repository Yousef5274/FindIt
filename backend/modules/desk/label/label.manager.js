// Label Manager - implements ILabel (internal to the Desk Service) (FR 14.2).
// Each desk item gets a unique, tamper-evident label ID: FI-XXXXXX-CC, where
// CC is a check code signed with the server's secret. A hand-written or
// altered label fails verifyLabel().
const crypto = require("crypto");

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function checkCode(body) {
    const secret = process.env.DATA_ENCRYPTION_KEY || process.env.JWT_SECRET || "findit";
    const digest = crypto.createHmac("sha256", secret).update(body).digest();
    return ALPHABET[digest[0] % ALPHABET.length] + ALPHABET[digest[1] % ALPHABET.length];
}

// ILabel.createLabel(itemId) -> a new label code
function createLabel() {
    const body = Array.from(crypto.randomBytes(6), b => ALPHABET[b % ALPHABET.length]).join("");
    return `FI-${body}-${checkCode(body)}`;
}

function verifyLabel(code) {
    const match = /^FI-([A-Z2-9]{6})-([A-Z2-9]{2})$/.exec(String(code || "").trim().toUpperCase());
    return Boolean(match) && checkCode(match[1]) === match[2];
}

// ILabel.printLabel(labelId) - what the printable label shows (the page prints it).
function printLabel(item) {
    return {
        labelCode: item.label_code,
        tamperEvident: verifyLabel(item.label_code),
        category: item.category,
        itemName: item.item_name,
        shelf: item.shelf_location,
        loggedAt: item.created_at,
        loggedBy: item.logged_by_name,
        qr: item.label_code
    };
}

module.exports = {
    createLabel,
    verifyLabel,
    printLabel
};
