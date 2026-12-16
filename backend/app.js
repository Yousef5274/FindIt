// The Express application: security middleware, the 10 services, error handling.
// server.js starts it; tests can import it without opening a port.
const crypto = require("crypto");
const express = require("express");
const storage = require("./shared/storage");
const { runJobsOnce } = require("./shared/jobs");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");

const { pool } = require("./shared/database");
const { requestContext } = require("./shared/request-context");
const services = require("./modules");
const { notFoundHandler, errorHandler } = require("./shared/middleware/error-handler");

const app = express();

// =====================================
// SECURITY
// =====================================

app.set("trust proxy", 1); // behind the host's proxy (Vercel): use the real client IP

app.use(helmet({
    // the frontend (another origin) shows the uploaded photos
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// CLIENT_URL may list several sites, comma-separated
// (e.g. the Vercel address and http://localhost:5173 for local work).
const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")
    .map(origin => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);

app.use(cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    credentials: true
}));

app.use(requestContext);
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));

app.use("/api", rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.RATE_LIMIT) || 200,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many requests. Please try again later."
    }
}));

// =====================================
// STATIC FILES
// =====================================

// Only the processed public photos (stored in the database, see shared/storage.js).
// Originals (FR 10.3) and dispute evidence are never served here.
// Photo names are random and never reused, so browsers may cache them for good.
app.get("/uploads/reports/:name", async (req, res) => {
    storage.send(res, await storage.read("public", req.params.name), {
        cache: "public, max-age=31536000, immutable"
    });
});

// =====================================
// INFO AND HEALTH
// =====================================

app.get("/", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Welcome to FindIt API",
        project: "Sherlock Campus",
        version: "1.0.0"
    });
});

app.get("/api", (req, res) => {
    res.status(200).json({
        success: true,
        project: "FindIt",
        services: services.map(service => service.name)
    });
});

app.get("/api/health", async (req, res) => {
    const result = await pool.query("SELECT NOW() AS database_time");

    res.status(200).json({
        success: true,
        message: "FindIt Backend is running successfully!",
        database: "connected",
        databaseTime: result.rows[0].database_time,
        timestamp: new Date().toISOString()
    });
});

// =====================================
// SCHEDULED JOBS (serverless hosting)
// =====================================

// Vercel's cron calls this once a day (vercel.json) with "Authorization: Bearer <CRON_SECRET>".
// A long-running server (server.js) runs the jobs on timers instead.
app.get("/api/cron/jobs", async (req, res) => {
    const secret = process.env.CRON_SECRET || "";
    const given = Buffer.from(req.get("authorization") || "");
    const expected = Buffer.from(`Bearer ${secret}`);

    if (!secret || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
        return res.status(401).json({ success: false, message: "Not allowed." });
    }

    const results = await runJobsOnce(services);
    res.status(200).json({ success: results.every(job => job.ok), results });
});

// =====================================
// THE 10 SERVICES
// =====================================

for (const service of services) {
    app.use("/api", service.router);
}

// =====================================
// ERRORS
// =====================================

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
