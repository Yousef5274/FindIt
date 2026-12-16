// Search Manager - implements ISearch (FR 6.1 - 6.3).
// Students search FOUND items only and see a limited card; the finder's
// identity, identifying fields and the hidden detail are never returned.
// Requires IImage (photos) and IRoles (staff see full details).
const searchModel = require("./search.model");
const image = require("../../image");
const governance = require("../../governance");
const { decrypt } = require("../../../shared/crypto");
const { badRequest, notFound } = require("../../../shared/errors");

const PAGE_SIZE = 20; // FR 6.2
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function readFilter(params = {}) {
    const filter = {
        category: params.category || null,
        building: params.building || null,
        dateFrom: params.dateFrom || null,
        dateTo: params.dateTo || null
    };

    for (const date of [filter.dateFrom, filter.dateTo]) {
        if (date && !DATE.test(date)) {
            throw badRequest("Dates must use the YYYY-MM-DD format.");
        }
    }

    return filter;
}

// ISearch.searchFound(filter, page) - FR 6.1, 6.2
async function searchFound(params = {}) {
    const filter = readFilter(params);
    const page = Math.max(parseInt(params.page, 10) || 1, 1);

    const [reports, total] = await Promise.all([
        searchModel.searchFound(filter, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
        countResults(filter)
    ]);

    return {
        reports,
        page,
        pageSize: PAGE_SIZE,
        total,
        totalPages: Math.ceil(total / PAGE_SIZE)
    };
}

// ISearch.countResults(filter)
async function countResults(filter) {
    return searchModel.countFound(filter);
}

// Who sees what of one report:
//   owner      everything, including their own hidden detail
//   staff      everything except the hidden detail (staff compare it only in FR 15.3)
//   others     an open found item's card (FR 6.2, 6.3); lost reports stay private
async function findVisibleReport(viewer, reportId) {
    const report = await searchModel.findReport(reportId);

    if (!report) {
        throw notFound("Report not found.");
    }

    const { private_detail: privateDetail, ...details } = report;

    if (report.user_id === viewer.id) {
        return { ...details, hidden_detail: decrypt(privateDetail), viewer: "owner" };
    }

    if (governance.roles.hasRole(viewer, "guard")) {
        return { ...details, has_hidden_detail: privateDetail !== null, viewer: "staff" };
    }

    if (report.report_type === "found" && ["open", "matched"].includes(report.status)) {
        return {
            id: report.id,
            report_type: report.report_type,
            category: report.category,
            building: report.building,
            event_date: report.event_date,
            status: report.status,
            created_at: report.created_at,
            viewer: "public"
        };
    }

    throw notFound("Report not found.");
}

async function viewReport(viewer, reportId) {
    const report = await findVisibleReport(viewer, reportId);

    return {
        ...report,
        images: await image.photoCheck.listPhotos(reportId)
    };
}

async function reportPhotos(viewer, reportId) {
    await findVisibleReport(viewer, reportId);
    return image.photoCheck.listPhotos(reportId);
}

async function categories() {
    return searchModel.listCategories();
}

module.exports = {
    searchFound,
    countResults,
    viewReport,
    reportPhotos,
    categories
};
