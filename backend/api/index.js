// Vercel entry point: every request is sent here (see ../vercel.json) and
// handled by the same Express app that server.js runs locally.
// Background jobs run from the daily cron route GET /api/cron/jobs (app.js).
require("../shared/env").assertEnv();

module.exports = require("../app");
