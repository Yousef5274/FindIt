// Role Manager - implements IRoles (FR 20.1, 20.2, 12.3).
// Roles: student, guard (Security Officer), supervisor (Security Supervisor).
// A supervisor can do everything a guard can (generalization in the use case diagram).
const rolesModel = require("./roles.model");
const auditManager = require("../audit/audit.manager");
const { badRequest, conflict, notFound } = require("../../../shared/errors");

const ROLES = ["student", "guard", "supervisor"];

// Roles that include other roles.
const INCLUDES = {
    supervisor: ["guard"]
};

// IRoles.hasRole(user, role) - true if the user has the role or a role that includes it.
function hasRole(user, role) {
    if (!user) {
        return false;
    }

    return user.role === role || (INCLUDES[user.role] || []).includes(role);
}

const PAGE_SIZE = 25;

// For the supervisor's "Staff & access" page.
async function listUsers(params = {}) {
    const page = Math.max(parseInt(params.page, 10) || 1, 1);

    if (params.role && !ROLES.includes(params.role)) {
        throw badRequest("Unknown role.");
    }

    const rows = await rolesModel.listUsers({
        search: params.search?.trim() || null,
        role: params.role || null,
        locked: params.locked === "true" ? true : null,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE
    });

    const total = rows[0]?.total || 0;

    return {
        users: rows.map(({ total: _t, ...user }) => user),
        page,
        pageSize: PAGE_SIZE,
        total,
        totalPages: Math.ceil(total / PAGE_SIZE)
    };
}

// IRoles.assignRole(staffId, role) - FR 20.1: supervisors give the roles guard and supervisor.
async function assignRole(supervisor, userId, role) {
    if (!ROLES.includes(role)) {
        throw badRequest("Role must be student, guard or supervisor.");
    }

    if (userId === supervisor.id) {
        throw badRequest("You cannot change your own role.");
    }

    const user = await rolesModel.findUser(userId);

    if (!user || !user.is_active) {
        throw notFound("User not found.");
    }

    if (user.role === role) {
        return user;
    }

    if (user.role === "supervisor" && (await rolesModel.countSupervisors()) <= 1) {
        throw conflict("FindIt needs at least one security supervisor.");
    }

    const updated = await rolesModel.setRole(userId, role);

    await auditManager.logAction({
        actorId: supervisor.id,
        action: "role.assign",
        entityType: "user",
        entityId: userId,
        before: { role: user.role },
        after: { role }
    });

    return updated;
}

// FR 12.3: lock an account pending security review (3 failed claims) ...
async function lockForReview(userId, reason) {
    const updated = await rolesModel.setReviewLock(userId, true);

    await auditManager.logAction({
        action: "account.review_locked",
        entityType: "user",
        entityId: userId,
        details: { reason }
    });

    return updated;
}

// ... and a supervisor ends the review.
async function setReviewLock(supervisor, userId, locked) {
    if (typeof locked !== "boolean") {
        throw badRequest("locked must be true or false.");
    }

    const user = await rolesModel.findUser(userId);

    if (!user || !user.is_active) {
        throw notFound("User not found.");
    }

    const updated = await rolesModel.setReviewLock(userId, locked);

    await auditManager.logAction({
        actorId: supervisor.id,
        action: locked ? "account.review_locked" : "account.review_unlocked",
        entityType: "user",
        entityId: userId,
        before: { review_locked: user.review_locked },
        after: { review_locked: locked }
    });

    return updated;
}

module.exports = {
    ROLES,
    hasRole,
    listUsers,
    assignRole,
    lockForReview,
    setReviewLock
};
