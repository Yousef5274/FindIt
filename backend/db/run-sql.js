// Runs a SQL file against the database configured in backend/.env.
//   npm run db:schema    -> db/schema.sql (new, empty database)
//   npm run db:migrate   -> db/migrations/001 ... 004 (existing Supabase database; each is safe to re-run)
const fs = require("fs");
const path = require("path");
const { pool } = require("../shared/database");

async function main() {
    const file = process.argv[2];

    if (!file) {
        console.error("Usage: node db/run-sql.js <file.sql>");
        process.exit(1);
    }

    const sql = fs.readFileSync(path.resolve(file), "utf8");

    console.log(`Running ${file} on ${process.env.DB_HOST}/${process.env.DB_NAME} ...`);
    await pool.query(sql);
    console.log("Done.");
}

main()
    .catch(error => {
        console.error("FAILED:", error.message);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
