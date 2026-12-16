// The settings the API cannot run without (see .env.example).
// Checked at start-up by server.js (local) and api/index.js (Vercel), so a
// missing value stops the app with a clear message instead of failing later.
const REQUIRED = ["DB_HOST", "DB_PORT", "DB_USER", "DB_PASSWORD", "DB_NAME", "JWT_SECRET", "DATA_ENCRYPTION_KEY", "CLIENT_URL"];

function missingEnv() {
    return REQUIRED.filter(name => !process.env[name]);
}

function assertEnv() {
    const missing = missingEnv();

    if (missing.length) {
        throw new Error(`Missing environment variables: ${missing.join(", ")}. See backend/.env.example.`);
    }
}

// true when running as a Vercel function (no long-running process, read-only disk)
const onVercel = Boolean(process.env.VERCEL);

module.exports = {
    REQUIRED,
    missingEnv,
    assertEnv,
    onVercel
};
