// Audit Controller: HTTP endpoints for IAudit (supervisor only).
const auditManager = require("./audit.manager");

async function search(req, res) {
    const result = await auditManager.searchLog(req.query);

    res.status(200).json({
        success: true,
        count: result.entries.length,
        ...result
    });
}

module.exports = {
    search
};
