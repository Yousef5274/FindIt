// PostgreSQL connection pool shared by every service.
const path = require("path");
const { Pool } = require("pg");

require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });

const { onVercel } = require("./env");

const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    // Supabase needs SSL; set DB_SSL=false for a local PostgreSQL.
    ssl: process.env.DB_SSL === "false"
        ? false
        : { rejectUnauthorized: false },
    // On Vercel many small function instances share Supabase's connection limit,
    // so each keeps only a few connections and lets idle ones go quickly.
    max: Number(process.env.DB_POOL_MAX) || (onVercel ? 3 : 10),
    idleTimeoutMillis: onVercel ? 5000 : 10000,
    connectionTimeoutMillis: 15000
});

pool.on("error", (error) => {
    console.error("Database pool error:", error.message);
});

// Vercel: close idle connections before a function instance is suspended
if (onVercel) {
    require("@vercel/functions").attachDatabasePool(pool);
}

async function query(text, params) {
    return pool.query(text, params);
}

// Runs fn(client) inside BEGIN / COMMIT, rolling back if it throws.
async function transaction(fn) {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");
        const result = await fn(client);
        await client.query("COMMIT");
        return result;
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}

module.exports = {
    pool,
    query,
    transaction
};
