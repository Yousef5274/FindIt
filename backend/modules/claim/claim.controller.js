// Claim Controller: HTTP endpoints for IOwnership, IHandoverPlan and IToken.
const ownershipManager = require("./ownership/ownership.manager");
const handoverPlanManager = require("./handover-plan/handover-plan.manager");
const tokenManager = require("./token/token.manager");

async function question(req, res) {
    res.status(200).json({ success: true, ...(await ownershipManager.startClaim(req.user, req.params.id)) });
}

async function submit(req, res) {
    const result = await ownershipManager.answerQuestion(req.user, req.body);
    res.status(result.claim.status === "rejected" ? 200 : 201).json({ success: true, ...result });
}

async function mine(req, res) {
    const claims = await ownershipManager.myClaims(req.user);
    res.status(200).json({ success: true, count: claims.length, claims });
}

async function handovers(req, res) {
    const list = await handoverPlanManager.myHandovers(req.user);
    res.status(200).json({ success: true, count: list.length, handovers: list });
}

async function plan(req, res) {
    res.status(200).json({ success: true, handover: await handoverPlanManager.getPlan(req.user, req.params.id) });
}

async function chooseMethod(req, res) {
    const handover = await handoverPlanManager.chooseMethod(req.user, req.params.id, req.body);
    res.status(200).json({ success: true, message: "Handover plan saved.", handover });
}

async function token(req, res) {
    res.set("Cache-Control", "no-store");
    res.status(200).json({ success: true, ...(await tokenManager.issueToken(req.user, req.params.id)) });
}

async function scan(req, res) {
    const result = await tokenManager.scanToken(req.user, req.body);

    res.status(200).json({
        success: true,
        message: result.completed
            ? `Handover complete: "${result.itemName}" is recovered.`
            : `Code accepted. Now the ${result.waitingFor}'s code must be scanned.`,
        ...result
    });
}

module.exports = {
    question,
    submit,
    mine,
    handovers,
    plan,
    chooseMethod,
    token,
    scan
};
