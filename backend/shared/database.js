// PostgreSQL connection pool shared by every service.
const path = require("path");
const { Pool } = require("pg");

require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });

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
    max: Number(process.env.DB_POOL_MAX) || 10,
    connectionTimeoutMillis: 15000
});

pool.on("error", (error) => {
    console.error("Database pool error:", error.message);
});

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
