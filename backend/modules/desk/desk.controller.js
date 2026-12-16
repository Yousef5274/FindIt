// Desk Controller: HTTP endpoints for IIntake, IVerification and IDispute.
const intakeManager = require("./intake/intake.manager");
const verificationManager = require("./verification/verification.manager");
const disputeManager = require("./dispute/dispute.manager");
const claim = require("../claim");
const storage = require("../../shared/storage");

// ---- intake (FR 14) ----
async function logItem(req, res) {
    const result = await intakeManager.logItem(req.user, req.body, req.files);
    res.status(201).json({
        success: true,
        message: `Item logged with label ${result.item.label_code}.${result.matches.length ? ` ${result.matches.length} lost report(s) may match.` : ""}`,
        ...result
    });
}

async function items(req, res) {
    res.status(200).json({ success: true, ...(await intakeManager.listItems(req.query)) });
}

async function item(req, res) {
    res.status(200).json({ success: true, ...(await intakeManager.shelfLocation(req.user, req.params.id)) });
}

async function moveItem(req, res) {
    const item = await intakeManager.moveItem(req.user, req.params.id, req.body?.shelf);
    res.status(200).json({ success: true, message: "Shelf updated.", item });
}

// ---- verification (FR 15, 14.4) ----
async function pendingClaims(req, res) {
    const claims = await verificationManager.pendingClaims(req.user);
    res.status(200).json({ success: true, count: claims.length, claims });
}

async function claimDetails(req, res) {
    res.status(200).json({ success: true, claim: await verificationManager.claimDetails(req.user, req.params.id) });
}

async function recentDecisions(req, res) {
    res.status(200).json({ success: true, decisions: await verificationManager.recentDecisions() });
}

async function decide(req, res) {
    res.status(200).json({ success: true, ...(await verificationManager.decide(req.user, req.params.id, req.body)) });
}

async function handovers(req, res) {
    const list = await claim.handoverPlan.deskHandovers();
    res.status(200).json({ success: true, count: list.length, handovers: list });
}

async function release(req, res) {
    const result = await verificationManager.release(req.user, req.body);
    res.status(200).json({
        success: true,
        message: result.completed ? `Released: "${result.itemName}" is recovered.` : `Code accepted. Waiting for the ${result.waitingFor}'s code.`,
        ...result
    });
}

// ---- disputes (FR 17) ----
async function disputes(req, res) {
    const list = await disputeManager.listDisputes(req.user, req.query.status);
    res.status(200).json({ success: true, count: list.length, disputes: list });
}

async function dispute(req, res) {
    res.status(200).json({ success: true, dispute: await disputeManager.getDispute(req.user, req.params.id) });
}

async function addEvidence(req, res) {
    const evidence = await disputeManager.addEvidence(req.user, req.params.id, req.file, req.body);
    res.status(201).json({ success: true, message: "Evidence added.", evidence });
}

async function evidenceFile(req, res) {
    storage.send(res, await disputeManager.evidenceFile(req.user, req.params.evidenceId));
}

async function decideDispute(req, res) {
    const result = await disputeManager.decide(req.user, req.params.id, req.body);
    res.status(200).json({ success: true, message: "Decision recorded. Everyone has been notified.", dispute: result });
}

module.exports = {
    logItem,
    items,
    item,
    moveItem,
    pendingClaims,
    claimDetails,
    recentDecisions,
    decide,
    handovers,
    release,
    disputes,
    dispute,
    addEvidence,
    evidenceFile,
    decideDispute
};
