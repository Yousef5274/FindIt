// Starts the FindIt API as a normal long-running server (local development).
// On Vercel, api/index.js is the entry point instead. See app.js for the application itself.
require("dotenv").config({ path: require("path").join(__dirname, ".env"), quiet: true });

// Stop at once, with a clear message, if a required setting is missing.
try {
    require("./shared/env").assertEnv();
} catch (error) {
    console.error(error.message);
    process.exit(1);
}

const app = require("./app");
const services = require("./modules");
const { pool } = require("./shared/database");
const { startJobs } = require("./shared/jobs");

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
    console.log("====================================");
    console.log("       FINDIT BACKEND SERVER");
    console.log("====================================");
    console.log(`Server: http://localhost:${PORT}`);
    console.log(`Health: http://localhost:${PORT}/api/health`);
    console.log("Environment:", process.env.NODE_ENV);
    console.log("====================================");
});

const stopJobs = startJobs(services);

const shutdown = () => {
    console.log("Shutting down FindIt server...");
    stopJobs();

    server.close(async () => {
        try {
            await pool.end();
            console.log("Database connection closed.");
            process.exit(0);
        } catch (error) {
            console.error("Shutdown error:", error);
            process.exit(1);
        }
    });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
