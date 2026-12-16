// Governance Controller: HTTP endpoints for IRoles, IRetention and IDisposal (supervisors only).
const rolesManager = require("./roles/roles.manager");
const retentionManager = require("./retention/retention.manager");
const disposalManager = require("./disposal/disposal.manager");

async function users(req, res) {
    res.status(200).json({ success: true, ...(await rolesManager.listUsers(req.query)) });
}

async function assignRole(req, res) {
    const user = await rolesManager.assignRole(req.user, req.params.id, req.body?.role);
    res.status(200).json({ success: true, message: "Role updated.", user });
}

async function reviewLock(req, res) {
    const user = await rolesManager.setReviewLock(req.user, req.params.id, req.body?.locked);
    res.status(200).json({ success: true, message: user.review_locked ? "Account locked for review." : "Account unlocked.", user });
}

async function categories(req, res) {
    res.status(200).json({ success: true, categories: await retentionManager.listCategories() });
}

async function setRetention(req, res) {
    const category = await retentionManager.setRetention(req.user, req.params.name, req.body?.retentionDays);
    res.status(200).json({ success: true, message: "Retention period saved.", category });
}

async function runRetention(req, res) {
    const result = await retentionManager.runRetention();
    res.status(200).json({ success: true, message: `${result.queued} item(s) queued, ${result.purged} case(s) purged.`, ...result });
}

async function disposals(req, res) {
    const requests = await disposalManager.listRequests(req.query.status);
    res.status(200).json({ success: true, count: requests.length, requests });
}

async function decideDisposal(req, res) {
    const result = await disposalManager.approve(req.user, req.params.id, req.body);
    res.status(200).json({ success: true, message: `Request ${result.status}.`, request: result });
}

module.exports = {
    users,
    assignRole,
    reviewLock,
    categories,
    setRetention,
    runRetention,
    disposals,
    decideDisposal
};
