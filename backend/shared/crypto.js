// AES-256-GCM encryption for hidden details and claim answers (FR 3.4, NFR 3).
// Stored format: "<iv>.<authTag>.<ciphertext>", each part base64.
// The key comes from DATA_ENCRYPTION_KEY (64 hex characters = 32 bytes).
const crypto = require("crypto");

const ALGORITHM = "aes-256-gcm";

function getKey() {
    const hex = process.env.DATA_ENCRYPTION_KEY || "";

    if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
        throw new Error(
            "DATA_ENCRYPTION_KEY must be 64 hex characters. See backend/.env.example."
        );
    }

    return Buffer.from(hex, "hex");
}

function encrypt(plainText) {
    if (plainText === null || plainText === undefined || plainText === "") {
        return null;
    }

    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
    const encrypted = Buffer.concat([
        cipher.update(String(plainText), "utf8"),
        cipher.final()
    ]);

    return [
        iv.toString("base64"),
        cipher.getAuthTag().toString("base64"),
        encrypted.toString("base64")
    ].join(".");
}

function decrypt(stored) {
    if (!stored) {
        return null;
    }

    const [iv, tag, data] = stored.split(".");
    const decipher = crypto.createDecipheriv(
        ALGORITHM,
        getKey(),
        Buffer.from(iv, "base64")
    );
    decipher.setAuthTag(Buffer.from(tag, "base64"));

    return Buffer.concat([
        decipher.update(Buffer.from(data, "base64")),
        decipher.final()
    ]).toString("utf8");
}

module.exports = {
    encrypt,
    decrypt
};
