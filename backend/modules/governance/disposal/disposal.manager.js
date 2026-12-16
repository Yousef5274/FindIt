// Disposal Manager - implements IDisposal (internal to the Governance Service) (FR 19.2, 19.3).
// Nothing is donated or disposed of until a supervisor approves it (FR 19.3).
const disposalModel = require("./disposal.model");
const auditManager = require("../audit/audit.manager");
const { transaction } = require("../../../shared/database");
const { badRequest, notFound } = require("../../../shared/errors");

const KINDS = ["donate", "dispose"];

// IDisposal.requestDisposal(itemId, kind)
async function requestDisposal(deskItemId, kind) {
    if (!KINDS.includes(kind)) {
        throw badRequest("Kind must be donate or dispose.");
    }

    const request = await disposalModel.insertRequest(deskItemId, kind);

    await auditManager.logAction({
        action: "disposal.request",
        entityType: "desk_item",
        entityId: deskItemId,
        details: { kind, requestId: request.id }
    });

    return request;
}

async function listRequests(status) {
    if (status && !["pending", "approved", "rejected"].includes(status)) {
        throw badRequest("Status must be pending, approved or rejected.");
    }

    return disposalModel.listRequests(status);
}

// IDisposal.approve(requestId, supervisorId) - FR 19.3 (approve or reject).
async function approve(supervisor, requestId, body = {}) {
    if (typeof body.approve !== "boolean") {
        throw badRequest("approve must be true or false.");
    }

    const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) || null : null;

    return transaction(async client => {
        const request = await disposalModel.findRequest(requestId, client);

        if (!request) {
            throw notFound("Request not found.");
        }

        if (request.status !== "pending") {
            throw badRequest(`This request was already ${request.status}.`);
        }

        const status = body.approve ? "approved" : "rejected";
        await disposalModel.decide(client, requestId, status, supervisor.id, note);

        if (body.approve) {
            await disposalModel.completeItem(client, request);
        }

        await auditManager.logAction({
            actorId: supervisor.id,
            action: `disposal.${status}`,
            entityType: "desk_item",
            entityId: request.desk_item_id,
            details: { kind: request.kind, note }
        }, client);

        return { id: requestId, status, kind: request.kind };
    });
}

module.exports = {
    requestDisposal,
    listRequests,
    approve
};
