// =====================================================================
// SS3 Image Service - Ahmed Ataf
// Provides IImage = IPhotoCheck + IBlur + IAttributes + IOcr (used by the Report and Desk services)
// Requires -
// Components: Photo Check Manager, Privacy Blur Manager, Attribute Manager, OCR Manager
// =====================================================================
const express = require("express");
const upload = require("../../shared/middleware/upload");
const { authenticate } = require("../account/session/session.middleware");
const controller = require("./image.controller");

const router = express.Router();

router.post("/images/analyze", authenticate, upload.array("images", 1), controller.analyze);
router.get("/images/:id/original", authenticate, controller.original);

module.exports = {
    name: "Image Service",
    router,

    // how alike two photos' fingerprints / main colours are (used by the Match Service)
    compare: {
        fingerprints: require("./image.processing").fingerprintSimilarity,
        colors: require("./image.processing").colorSimilarity
    },

    photoCheck: require("./photo-check/photo-check.manager"),
    privacyBlur: require("./privacy-blur/privacy-blur.manager"),
    attribute: require("./attribute/attribute.manager"),
    ocr: require("./ocr/ocr.manager")
};
