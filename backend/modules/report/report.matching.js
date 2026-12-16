// "Manage Reports <<include>> Manage Matches": saving a report starts matching
// (FR 4.4). Matching runs after the report is saved, so a matching problem
// never loses the student's report (NFR 2: the rest keeps working).
const match = require("../match");
const image = require("../image");
const { ifImplemented } = require("../../shared/optional");

async function startMatching(reportId) {
    try {
        await ifImplemented(match.candidate.startMatching, [reportId]);
    } catch (error) {
        console.error(`Matching failed for report ${reportId}:`, error.message);
    }
}

// FR 10.2: read text (serial numbers, names) on the photos in the background,
// then match again with it. Without photos there is nothing to read.
function readTextInBackground(reportId, photoCount) {
    if (photoCount > 0) {
        image.ocr.processInBackground(reportId, { suggestBrand: image.attribute.brandFromText }, startMatching);
    }
}

module.exports = {
    startMatching,
    readTextInBackground
};
