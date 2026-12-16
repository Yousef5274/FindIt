// Image Controller: the two HTTP endpoints of the Image Service.
const attributeManager = require("./attribute/attribute.manager");
const privacyBlurManager = require("./privacy-blur/privacy-blur.manager");
const storage = require("../../shared/storage");

// POST /images/analyze - one "image": quality check + suggested colour / brand / category (FR 9.1, 9.3)
async function analyze(req, res) {
    const suggestion = await attributeManager.suggestAttributes(req.files?.[0]);

    res.status(200).json({
        success: true,
        ...suggestion
    });
}

// GET /images/:id/original - security staff only (FR 10.3)
async function original(req, res) {
    storage.send(res, await privacyBlurManager.viewOriginal(req.params.id, req.user));
}

module.exports = {
    analyze,
    original
};
