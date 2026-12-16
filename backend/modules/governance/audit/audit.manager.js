// Audit Manager - implements IAudit (FR 20.3, 20.4).
// Every service calls governance.audit.logAction(...) after an action.
const auditModel = require("./audit.model");

const PAGE_SIZE = 50;

// IAudit.logAction(entry)
// entry = { actorId, action, entityType, entityId?, details?, before?, after?, ipAddress? }
// Pass a transaction client as the second argument to log inside that transaction.
async function logAction(entry, client) {
    return auditModel.insertEntry(entry, client);
}

// IAudit.searchLog(filter) - FR 20.4: search by user, action and date.
async function searchLog(params = {}) {
    const page = Math.max(parseInt(params.page, 10) || 1, 1);

    const entries = await auditModel.searchEntries({
        actorId: params.userId || null,
        action: params.action || null,
        dateFrom: params.dateFrom || null,
        dateTo: params.dateTo || null,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE
    });

    return { entries, page, pageSize: PAGE_SIZE };
}

module.exports = {
    logAction,
    searchLog
};
