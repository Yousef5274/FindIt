// requireRole("guard"): lets a request through only if the signed-in user
// has one of the given roles (FR 20.2). Use it after authenticate.
// Refused attempts are written to the audit log (Manage Governance, alternate scenario 5).
const rolesManager = require("./roles.manager");
const auditManager = require("../audit/audit.manager");
const { unauthorized, forbidden } = require("../../../shared/errors");

function requireRole(...roles) {
    return async (req, res, next) => {
        if (!req.user) {
            throw unauthorized();
        }

        if (!roles.some(role => rolesManager.hasRole(req.user, role))) {
            await auditManager.logAction({
                actorId: req.user.id,
                action: "access.denied",
                entityType: "endpoint",
                details: { method: req.method, path: req.originalUrl, required: roles },
                ipAddress: req.ip
            });

            throw forbidden();
        }

        next();
    };
}

module.exports = {
    requireRole
};
