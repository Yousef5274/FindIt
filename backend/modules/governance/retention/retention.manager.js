// Retention Manager - implements IRetention (FR 19.1, 19.2, 19.4).
//   19.1 supervisors set a retention period per category (default 60 days)
//   19.2 desk items past their period are queued for donation or disposal
//   19.4 personal data of closed cases is deleted when their period ends
const retentionModel = require("./retention.model");
const disposalManager = require("../disposal/disposal.manager");
const auditManager = require("../audit/audit.manager");
const storage = require("../../../shared/storage");
const { transaction } = require("../../../shared/database");
const { badRequest, notFound } = require("../../../shared/errors");

const MAX_DAYS = 3650;

async function listCategories() {
    return retentionModel.listCategories();
}

// IRetention.setRetention(category, days)
async function setRetention(supervisor, category, value) {
    const days = Number(value);

    if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
        throw badRequest(`Retention must be a whole number of days between 1 and ${MAX_DAYS}.`);
    }

    const before = await retentionModel.findCategory(category);

    if (!before) {
        throw notFound("Category not found.");
    }

    const updated = await retentionModel.setRetention(category, days, supervisor.id);

    await auditManager.logAction({
        actorId: supervisor.id,
        action: "retention.set",
        entityType: "item_category",
        details: { category },
        before: { retention_days: before.retention_days },
        after: { retention_days: days }
    });

    return updated;
}

// IRetention.dueItems() - FR 19.2: queue every desk item past its period.
// ID cards are disposed of (returned to the issuer); everything else is donated.
async function dueItems() {
    const items = await retentionModel.itemsPastRetention();

    for (const item of items) {
        await disposalManager.requestDisposal(item.desk_item_id, item.category === "ID & Cards" ? "dispose" : "donate");
    }

    return items.length;
}

// FR 19.4: delete the personal data linked to closed cases past their period.
async function purgeClosedCases() {
    const ids = await retentionModel.closedCasesToPurge();

    for (const reportId of ids) {
        const files = await retentionModel.filesOfCase(reportId);

        // the files go in the same transaction as the rows that point at them
        await transaction(async client => {
            await retentionModel.purgeCase(client, reportId);
            await storage.remove("original", files.originals, client);
            await storage.remove("evidence", files.evidence, client);
            await auditManager.logAction({ action: "retention.purge", entityType: "report", entityId: reportId }, client);
        });
    }

    return ids.length;
}

// The daily retention run (also started by hand from the supervisor dashboard).
async function runRetention() {
    return {
        queued: await dueItems(),
        purged: await purgeClosedCases()
    };
}

module.exports = {
    listCategories,
    setRetention,
    dueItems,
    purgeClosedCases,
    runRetention
};
