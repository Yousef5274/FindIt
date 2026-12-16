// Verification Manager - implements IVerification (FR 15.1 - 15.3, 14.4).
//   15.1 pending claims ordered by submission time, with the item and a risk score
//   15.2 the officer approves or rejects with a written note
//   15.3 the claimant's answer is shown next to the stored hidden detail(s) -
//        to officers only (this is the only place both are decrypted)
//   14.4 release happens through the owner's QR scan + ID check (Claim Service)
const verificationModel = require("./verification.model");
const claim = require("../../claim");
const governance = require("../../governance");
const { decrypt } = require("../../../shared/crypto");
const { maskIdNumbers } = require("../../../shared/text");
const { badRequest, notFound } = require("../../../shared/errors");

const MIN_NOTE = 5;

function present(row) {
    const { private_answer: answer, finder_detail: finderDetail, owner_detail: ownerDetail, ...rest } = row;

    return {
        ...rest,
        risk_level: row.risk_score >= 60 ? "high" : row.risk_score >= 30 ? "medium" : "low",
        answer: maskIdNumbers(decrypt(answer) || "") || "(removed after the retention period)",
        finder_hidden_detail: maskIdNumbers(decrypt(finderDetail)),       // what the finder saw on the item
        owner_hidden_detail: maskIdNumbers(decrypt(ownerDetail))          // from the claimant's own lost report
    };
}

// IVerification.pendingClaims()
async function pendingClaims(officer) {
    const rows = await verificationModel.pendingClaims();

    await governance.audit.logAction({
        actorId: officer.id,
        action: "claims.view_answers",
        entityType: "claim",
        details: { count: rows.length }
    });

    return rows.map(present);
}

async function claimDetails(officer, claimId) {
    const row = await verificationModel.findClaim(claimId);

    if (!row) {
        throw notFound("Claim not found.");
    }

    await governance.audit.logAction({
        actorId: officer.id, action: "claims.view_answers", entityType: "claim", entityId: claimId
    });

    return present(row);
}

async function recentDecisions() {
    return verificationModel.recentDecisions(20);
}

// IVerification.decide(claimId, approve, note) - FR 15.2
async function decide(officer, claimId, body = {}) {
    if (typeof body.approve !== "boolean") {
        throw badRequest("approve must be true or false.");
    }

    const note = typeof body.note === "string" ? body.note.trim() : "";

    if (note.length < MIN_NOTE || note.length > 1000) {
        throw badRequest(`Please write a note for your decision (${MIN_NOTE} to 1000 characters).`);
    }

    if (body.approve) {
        const result = await claim.ownership.approve(claimId, officer, note);

        return result.disputed
            ? { outcome: "disputed", message: "Another claim on this item was already approved, so a dispute was opened for a supervisor.", dispute: result.dispute }
            : { outcome: "approved", message: "Claim approved. The owner can now arrange the handover.", handover: result.handover };
    }

    await claim.ownership.reject(claimId, officer, note);
    return { outcome: "rejected", message: "Claim rejected. The claimant and the finder were notified." };
}

// FR 14.4: release at the desk = scan the owner's QR + confirm the ID check.
async function release(officer, body = {}) {
    return claim.token.scanToken(officer, body);
}

module.exports = {
    pendingClaims,
    claimDetails,
    recentDecisions,
    decide,
    release
};
