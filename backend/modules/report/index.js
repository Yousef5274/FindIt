// =====================================================================
// SS2 Report Service - Ahmed Mohamed
// Provides IReport = ILostReport + IFoundReport + ITracking + ISearch (port IStudentPortal)
// Requires IImage, IMatch, IMessage
// Components: Lost Report Manager, Found Report Manager, Tracking Manager, Search Manager
// =====================================================================
const express = require("express");
const upload = require("../../shared/middleware/upload");
const { authenticate } = require("../account/session/session.middleware");
const lostReportController = require("./lost-report/lost-report.controller");
const foundReportController = require("./found-report/found-report.controller");
const trackingController = require("./tracking/tracking.controller");
const searchController = require("./search/search.controller");
const trackingManager = require("./tracking/tracking.manager");

const router = express.Router();
const photos = upload.array("images", 5);

router.use("/reports", authenticate);

// Create (JSON, or multipart/form-data with up to 5 "images")
router.post("/reports/lost", photos, lostReportController.create);
router.post("/reports/found", photos, foundReportController.create);

// Search and view
router.get("/reports", searchController.search);
router.get("/reports/categories", searchController.categories);
router.get("/reports/mine", trackingController.myReports);
router.get("/reports/:id", searchController.view);
router.get("/reports/:id/images", searchController.photos);

// Change your own report
router.patch("/reports/:id", trackingController.edit);
router.patch("/reports/:id/close", trackingController.close);
router.post("/reports/:id/reopen", trackingController.reopen);
router.post("/reports/:id/images", photos, trackingController.attachPhotos);
router.patch("/reports/:id/hidden-detail", lostReportController.setHiddenDetail);
router.patch("/reports/:id/custody", foundReportController.setCustody);

module.exports = {
    name: "Report Service",
    router,

    // Periodic work (started by server.js)
    jobs: [
        { name: "expire reports after 30 days (FR 5.4)", everyMinutes: 15, run: () => trackingManager.expireReports() }
    ],

    lostReport: require("./lost-report/lost-report.manager"),
    foundReport: require("./found-report/found-report.manager"),
    tracking: trackingManager,
    search: require("./search/search.manager")
};
