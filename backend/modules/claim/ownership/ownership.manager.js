// Ownership Manager - implements IOwnership (FR 12.1 - 12.4, 8.4, 15.2).
//   12.1 a claimant answers a hidden-detail question before seeing any detail
//   12.2 a wrong answer is rejected and the attempt is logged
//   12.3 3 failed claims on different items lock the account for review
//   12.4 2+ users passing the check on one item -> a dispute
// The answer is compared with the finder's hidden verification detail when
// there is one; otherwise (and when it is unclear) a security officer decides
// (FR 15). The answer is stored encrypted and only officers see it (FR 15.3).
const ownershipModel = require("./ownership.model");
const handoverPlanManager = require("../handover-plan/handover-plan.manager");
const message = require("../../message");
const governance = require("../../governance");
const { encrypt, decrypt } = require("../../../shared/crypto");
const { coverage, similarity } = require("../../../shared/text");
const { transaction } = require("../../../shared/database");
const { badRequest, conflict, forbidden, notFound } = require("../../../shared/errors");

const desk = () => require("../../desk"); // lazy: Desk also requires this service

const QUESTION = "Describe something about this item that is not in the listing - a mark or scratch, a sticker, what is inside it, the lock screen, a name written on it...";
const MIN_ANSWER = 3;
const MAX_ANSWER = 300;
const PASS = 0.4;        // answer covers enough of the hidden detail
const FAIL = 0.15;       // clearly wrong -> rejected at once (FR 12.2)
const MAX_FAILED = 3;    // FR 12.3

// The officer sees this 0-100 score next to each claim (FR 15.1).
function riskScore({ failedBefore, linkedMatch, answerCorrect, similarityScore, accountAgeDays, pendingClaims }) {
    let score = 10;
    score += 25 * failedBefore;
    if (!linkedMatch) score += 20;                                // claimed from search, no lost report
    if (answerCorrect === null) score += similarityScore === null ? 15 : 25;
    if (accountAgeDays < 7) score += 10;
    if (pendingClaims >= 3) score += 15;
    if (answerCorrect === true) score -= 15;
    return Math.max(0, Math.min(100, score));
}

async function loadClaimable(user, reportId) {
    const report = await ownershipModel.findClaimableReport(reportId);

    if (!report || !report.is_active || report.report_type !== "found") {
        throw notFound("Item not found.");
    }

    if (!["open", "matched"].includes(report.status)) {
        throw badRequest("This item can no longer be claimed.");
    }

    if (report.user_id === user.id) {
        throw badRequest("You reported finding this item yourself.");
    }

    return report;
}

// IOwnership.startClaim(itemId, userId) - FR 12.1: the question comes first.
async function startClaim(user, reportId) {
    const report = await loadClaimable(user, reportId);
    const existing = await ownershipModel.findClaimByUser(reportId, user.id);

    return {
        reportId,
        category: report.category,
        question: QUESTION,
        existingClaim: existing
    };
}

// FR 12.3
async function recordFailure(userId) {
    const failed = await ownershipModel.failedClaimItems(userId);

    if (failed >= MAX_FAILED && !(await ownershipModel.isReviewLocked(userId))) {
        await governance.roles.lockForReview(userId, `${failed} failed claims on different items`);
        await message.notification.notifyRole("supervisor", {
            title: "Account locked for review",
            message: `A student account was locked after ${failed} failed claims. Review it under Staff & access.`,
            type: "account_review"
        });
        return true;
    }

    return false;
}

// FR 12.4: two or more claimants passed the check -> one dispute for the supervisor.
async function detectConflict(reportId) {
    const passing = await ownershipModel.passingClaims(undefined, reportId);

    if (passing.length >= 2) {
        return desk().dispute.openDispute(reportId, passing.map(claim => claim.id));
    }

    return null;
}

// IOwnership.answerQuestion(claimId, answer) - the claim is submitted with the answer.
async function answerQuestion(user, body = {}) {
    const answer = typeof body.answer === "string" ? body.answer.trim() : "";

    if (answer.length < MIN_ANSWER || answer.length > MAX_ANSWER) {
        throw badRequest(`Your answer must be ${MIN_ANSWER} to ${MAX_ANSWER} characters.`);
    }

    const report = await loadClaimable(user, body.reportId);

    if (await ownershipModel.findClaimByUser(report.id, user.id)) {
        throw conflict("You already claimed this item.");
    }

    const match = await ownershipModel.findUserMatch(user.id, report.id, body.matchId);

    if (body.matchId && !match) {
        throw forbidden("That match is not yours.");
    }

    const reference = decrypt(report.private_detail);
    const score = reference ? Math.max(coverage(reference, answer), similarity(answer, reference)) : null;
    const answerCorrect = score === null ? null : score >= PASS ? true : score < FAIL ? false : null;
    const facts = await ownershipModel.accountFacts(user.id);
    const failedBefore = await ownershipModel.failedClaimItems(user.id);

    const claim = await transaction(async client => {
        const saved = await ownershipModel.insertClaim(client, {
            reportId: report.id,
            claimantId: user.id,
            matchId: match?.id || null,
            encryptedAnswer: encrypt(answer),
            answerCorrect,
            similarity: score === null ? null : Math.round(score * 1000) / 1000,
            riskScore: riskScore({
                failedBefore,
                linkedMatch: Boolean(match),
                answerCorrect,
                similarityScore: score,
                accountAgeDays: (Date.now() - new Date(facts.created_at)) / 86400000,
                pendingClaims: facts.pending_claims
            }),
            status: answerCorrect === false ? "rejected" : "pending"
        });

        await governance.audit.logAction({
            actorId: user.id,
            action: answerCorrect === false ? "claim.rejected_auto" : "claim.submit",
            entityType: "claim",
            entityId: saved.id,
            details: { reportId: report.id, matched: Boolean(match), check: answerCorrect }
        }, client);

        return saved;
    });

    if (claim.status === "rejected") {
        const locked = await recordFailure(user.id);
        return {
            claim,
            message: locked
                ? "Your answer did not match. Your account is now locked pending a security review."
                : "Your answer did not match this item, so the claim was not accepted."
        };
    }

    await message.notification.notifyRole("guard", {
        title: "New claim to verify",
        message: `A claim on a found ${report.category.toLowerCase()} item is waiting for verification.`,
        type: "claim_pending",
        reportId: report.id
    });

    const dispute = answerCorrect === true ? await detectConflict(report.id) : null;

    return {
        claim: dispute ? { ...claim, status: "disputed" } : claim,
        message: dispute
            ? "More than one person answered correctly, so a security supervisor will decide. Please upload evidence (e.g. a purchase photo)."
            : "Claim submitted. A security officer will check your answer - we'll notify you."
    };
}

// Approve a claim (officer decision FR 15.2, or the winner of a dispute FR 17.3).
// If another claim on the item was already approved, a dispute is opened instead (FR 12.4).
async function approve(claimId, actor, note) {
    const outcome = await transaction(async client => {
        const claim = await ownershipModel.lockClaim(client, claimId);

        if (!claim) {
            throw notFound("Claim not found.");
        }

        if (!["pending", "disputed"].includes(claim.status)) {
            throw badRequest(`This claim is already ${claim.status}.`);
        }

        const other = await ownershipModel.otherApprovedClaim(client, claim.report_id, claimId);

        if (other && claim.status === "pending") {
            return { conflictWith: other.id, claim };
        }

        if (other) {
            throw conflict("Another claim on this item was already approved.");
        }

        const decided = await ownershipModel.setDecision(client, claimId, "approved", actor.id, note);
        await ownershipModel.setReportStatus(client, claim.report_id, "claimed");

        const finderIsStudent = (await ownershipModel.finderRole(client, claim.finder_id)) === "student";
        const handover = await handoverPlanManager.createHandover({
            claimId,
            reportId: claim.report_id,
            ownerId: claim.claimant_id,
            finderId: finderIsStudent && claim.custody === "with_finder" ? claim.finder_id : null,
            highValue: claim.is_high_value
        }, client);

        let chat = null;
        if (finderIsStudent) {
            chat = await message.chat.openChat({
                ownerId: claim.claimant_id, finderId: claim.finder_id, reportId: claim.report_id, claimId
            }, client);
        }

        await governance.audit.logAction({
            actorId: actor.id,
            action: "claim.approve",
            entityType: "claim",
            entityId: claimId,
            before: { status: claim.status },
            after: { status: "approved" },
            details: { note }
        }, client);

        return { claim: { ...decided, finder_id: claim.finder_id, item_name: claim.item_name }, handover, chat };
    });

    if (outcome.conflictWith) {
        const dispute = await desk().dispute.openDispute(outcome.claim.report_id, [outcome.conflictWith, claimId]);
        return { disputed: true, dispute };
    }

    const { claim, handover } = outcome;

    await message.notification.notify(claim.claimant_id, {
        title: "Your claim was approved",
        message: `It's yours! Choose how to collect "${claim.item_name}" within 48 hours.`,
        type: "claim_approved",
        reportId: claim.report_id,
        urgent: true
    });

    // FR 8.4: the finder is told, without revealing the claimant
    await message.notification.notify(claim.finder_id, {
        title: "A claim on your item was accepted",
        message: `The owner of "${claim.item_name}" was verified. ${handover.finder_id ? "Open Handovers to arrange the return." : "The security desk will hand it over."}`,
        type: "claim_accepted_finder",
        reportId: claim.report_id
    });

    return { disputed: false, claim, handover, chatId: outcome.chat?.id || null };
}

// Reject a claim (officer FR 15.2, or the losers of a dispute FR 17.3).
async function reject(claimId, actor, note, { countsAsFailure = true } = {}) {
    const claim = await transaction(async client => {
        const current = await ownershipModel.lockClaim(client, claimId);

        if (!current) {
            throw notFound("Claim not found.");
        }

        if (!["pending", "disputed"].includes(current.status)) {
            throw badRequest(`This claim is already ${current.status}.`);
        }

        const decided = await ownershipModel.setDecision(client, claimId, "rejected", actor.id, note);

        await governance.audit.logAction({
            actorId: actor.id,
            action: "claim.reject",
            entityType: "claim",
            entityId: claimId,
            before: { status: current.status },
            after: { status: "rejected" },
            details: { note }
        }, client);

        return { ...decided, finder_id: current.finder_id, item_name: current.item_name };
    });

    await message.notification.notify(claim.claimant_id, {
        title: "Your claim was not approved",
        message: note ? `Security note: ${note}` : "The details you gave did not match this item.",
        type: "claim_rejected",
        reportId: claim.report_id
    });

    // FR 8.4
    await message.notification.notify(claim.finder_id, {
        title: "A claim on your item was declined",
        message: `A claim on "${claim.item_name}" did not pass verification. The item stays listed.`,
        type: "claim_declined_finder",
        reportId: claim.report_id
    });

    if (countsAsFailure) {
        await recordFailure(claim.claimant_id);
    }

    return claim;
}

async function myClaims(user) {
    return ownershipModel.claimsOf(user.id);
}

module.exports = {
    QUESTION,
    riskScore,
    startClaim,
    answerQuestion,
    approve,
    reject,
    detectConflict,
    myClaims
};
