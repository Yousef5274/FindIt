// Search Controller: HTTP endpoints for ISearch.
const searchManager = require("./search.manager");

async function search(req, res) {
    const result = await searchManager.searchFound(req.query);

    res.status(200).json({
        success: true,
        count: result.reports.length,
        ...result
    });
}

async function view(req, res) {
    const report = await searchManager.viewReport(req.user, req.params.id);

    res.status(200).json({
        success: true,
        report
    });
}

async function photos(req, res) {
    const images = await searchManager.reportPhotos(req.user, req.params.id);

    res.status(200).json({
        success: true,
        count: images.length,
        images
    });
}

async function categories(req, res) {
    res.status(200).json({
        success: true,
        categories: await searchManager.categories()
    });
}

module.exports = {
    search,
    view,
    photos,
    categories
};
