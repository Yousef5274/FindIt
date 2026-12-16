// Dispute Manager - implements IDispute (FR 17.1 - 17.4).
//   17.1 competing claims -> one dispute case, assigned to a security supervisor
//   17.2 each claimant uploads evidence (a purchase photo, a matching accessory...)
//   17.3 the supervisor records a decision with notes; the winner gets the item
//   17.4 every party is notified as soon as the decision is recorded
const fs = require("fs");
const disputeModel = require("./dispute.model");
const claim = require("../../claim");
const message = require("../../message");
const governance = require("../../governance");
const storage = require("../../../shared/storage");
const { decrypt } = require("../../../shared/crypto");
const { maskIdNumbers } = require("../../../shared/text");
const { transaction } = require("../../../shared/database");
const { badRequest, forbidden, notFound } = require("../../../shared/errors");

const removeTempFile = file => (file ? fs.promises.unlink(file.path).catch(() => {}) : Promise.resolve());

// IDispute.openDispute(itemId) - called by the Claim Service (FR 12.4).
async function openDispute(reportId, claimIds) {
    const existing = await disputeModel.findOpenForReport(reportId);
    const supervisorId = existing ? null : await disputeModel.leastBusySupervisor();

    const { dispute, claimants } = await transaction(async client => {
        const current = existing || await disputeModel.insertDispute(client, reportId, supervisorId);
        await disputeModel.cancelHandovers(client, claimIds);
        const marked = await disputeModel.markClaimsDisputed(client, claimIds);

        await governance.audit.logAction({
            action: existing ? "dispute.add_claims" : "dispute.open",
            entityType: "dispute",
            entityId: current.id,
            details: { reportId, claims: claimIds.length }
        }, client);

        return { dispute: current, claimants: marked.map(row => row.claimant_id) };
    });

    for (const userId of claimants) {
        await message.notification.notify(userId, {
            title: "Your claim needs evidence",
            message: "Someone else also claimed this item. Upload evidence (a purchase photo, a matching accessory...) within 3 days - a security supervisor will decide.",
            type: "dispute_opened",
            reportId,
            urgent: true
        });
    }

    if (!existing && dispute.assigned_to) {
        await message.notification.notify(dispute.assigned_to, {
            title: "New dispute assigned to you",
            message: "Two or more students passed the ownership check for the same item.",
            type: "dispute_assigned",
            reportId
        });
    }

    return dispute;
}

function isSupervisor(user) {
    return governance.roles.hasRole(user, "supervisor");
}

async function listDisputes(user, status) {
    if (status && !["open", "decided"].includes(status)) {
        throw badRequest("Status must be open or decided.");
    }

    return disputeModel.listDisputes({ status, claimantId: isSupervisor(user) ? null : user.id });
}

// One dispute: supervisors see everything; a claimant sees the status and their own evidence.
async function getDispute(user, disputeId) {
    const dispute = await disputeModel.findDispute(disputeId);

    if (!dispute) {
        throw notFound("Dispute not found.");
    }

    const claims = await disputeModel.claimsOfDispute(disputeId);

    if (isSupervisor(user)) {
        await governance.audit.logAction({ actorId: user.id, action: "dispute.view", entityType: "dispute", entityId: disputeId });

        return {
            ...dispute,
            finder_detail: maskIdNumbers(decrypt(dispute.finder_detail)),
            claims: claims.map(({ private_answer: answer, ...rest }) => ({ ...rest, answer: maskIdNumbers(decrypt(answer)) })),
            evidence: await disputeModel.listEvidence(disputeId)
        };
    }

    const mine = claims.find(row => row.claimant_id === user.id);

    if (!mine) {
        throw forbidden("This is not your dispute.");
    }

    return {
        id: dispute.id,
        status: dispute.status,
        item_name: dispute.item_name,
        category: dispute.category,
        primary_image: dispute.primary_image,
        evidence_deadline: dispute.evidence_deadline,
        decided_at: dispute.decided_at,
        my_claim_id: mine.id,
        outcome: dispute.status === "decided" ? (dispute.winner_claim_id === mine.id ? "won" : "lost") : null,
        decision_notes: dispute.status === "decided" ? dispute.decision_notes : null,
        evidence: await disputeModel.listEvidence(disputeId, user.id)
    };
}

// IDispute.addEvidence(caseId, file) - FR 17.2
// The upload arrives in uploads/tmp; it is copied into the database and the temp file deleted.
async function addEvidence(user, disputeId, file, body = {}) {
    let stored = false;

    try {
        const note = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";

        if (!file && note.length < 5) {
            throw badRequest("Add a photo or PDF, or describe your evidence (5+ characters).");
        }

        const dispute = await disputeModel.findDispute(disputeId);

        if (!dispute) {
            throw notFound("Dispute not found.");
        }

        if (dispute.status !== "open") {
            throw badRequest("This dispute was already decided.");
        }

        if (new Date(dispute.evidence_deadline) < Date.now()) {
            throw badRequest("The deadline for evidence has passed.");
        }

        const mine = (await disputeModel.claimsOfDispute(disputeId)).find(row => row.claimant_id === user.id && row.status === "disputed");

        if (!mine) {
            throw forbidden("Only the claimants of this dispute can add evidence.");
        }

        if (file) {
            await storage.save("evidence", file.filename, await fs.promises.readFile(file.path));
            stored = true;
        }

        const evidence = await disputeModel.insertEvidence({
            disputeId, claimId: mine.id, userId: user.id, fileName: file ? file.filename : "", note: note || null
        });

        await governance.audit.logAction({
            actorId: user.id, action: "dispute.evidence", entityType: "dispute", entityId: disputeId,
            details: { file: Boolean(file) }
        });

        return evidence;
    } catch (error) {
        if (stored) {
            await storage.remove("evidence", file.filename).catch(() => {});
        }

        throw error;
    } finally {
        await removeTempFile(file);
    }
}

// The evidence file: for supervisors and the person who uploaded it.
async function evidenceFile(user, evidenceId) {
    const evidence = await disputeModel.findEvidence(evidenceId);

    if (!evidence || !evidence.file_url) {
        throw notFound("Evidence not found.");
    }

    if (evidence.uploaded_by !== user.id && !isSupervisor(user)) {
        throw forbidden("You cannot open this evidence.");
    }

    const file = await storage.read("evidence", evidence.file_url);

    if (!file) {
        throw notFound("Evidence file not found.");
    }

    return file;
}

// FR 17.3 + 17.4: the supervisor's decision.
async function decide(supervisor, disputeId, body = {}) {
    const notes = typeof body.notes === "string" ? body.notes.trim() : "";

    if (notes.length < 5 || notes.length > 2000) {
        throw badRequest("Please write the reasons for your decision (5 to 2000 characters).");
    }

    const dispute = await disputeModel.findDispute(disputeId);

    if (!dispute) {
        throw notFound("Dispute not found.");
    }

    if (dispute.status !== "open") {
        throw badRequest("This dispute was already decided.");
    }

    const claims = await disputeModel.claimsOfDispute(disputeId);
    const winner = claims.find(row => row.id === body.winnerClaimId);

    if (!winner) {
        throw badRequest("Choose the winning claim from this dispute.");
    }

    // the winner gets the item (handover etc.); the others are rejected without counting as failed claims
    await claim.ownership.approve(winner.id, supervisor, `Dispute decision: ${notes}`);

    for (const other of claims.filter(row => row.id !== winner.id && row.status === "disputed")) {
        await claim.ownership.reject(other.id, supervisor, `Dispute decided for another claimant: ${notes}`, { countsAsFailure: false });
    }

    await transaction(async client => {
        const locked = await disputeModel.lockDispute(client, disputeId);
        if (locked.status !== "open") throw badRequest("This dispute was already decided.");
        await disputeModel.recordDecision(client, disputeId, winner.id, notes, supervisor.id);
        await governance.audit.logAction({
            actorId: supervisor.id, action: "dispute.decide", entityType: "dispute", entityId: disputeId,
            details: { winnerClaimId: winner.id, notes }
        }, client);
    });

    // FR 17.4: everyone is told at once
    for (const row of claims) {
        await message.notification.notify(row.claimant_id, {
            title: "Dispute decided",
            message: row.id === winner.id
                ? "The supervisor decided the item is yours. Arrange the handover within 48 hours."
                : "The supervisor decided the item belongs to another claimant.",
            type: "dispute_decided",
            reportId: dispute.report_id,
            urgent: true
        });
    }

    return { id: disputeId, status: "decided", winnerClaimId: winner.id };
}

module.exports = {
    openDispute,
    listDisputes,
    getDispute,
    addEvidence,
    evidenceFile,
    decide
};
