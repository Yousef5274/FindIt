// Deletion Manager - implements IDeletion (FR 2.4).
// FR 2.4 allows up to 30 days; FindIt deletes the personal data immediately.
const bcrypt = require("bcryptjs");
const deletionModel = require("./deletion.model");
const governance = require("../../governance");
const { transaction } = require("../../../shared/database");
const { badRequest, unauthorized, notFound } = require("../../../shared/errors");

// IDeletion.requestDeletion(userId) - the user confirms with their password.
async function requestDeletion(userId, password) {
    if (!password) {
        throw badRequest("Please confirm with your password.");
    }

    const hash = await deletionModel.findPasswordHash(userId);

    if (!hash) {
        throw notFound("User not found.");
    }

    if (!(await bcrypt.compare(password, hash))) {
        throw unauthorized("Password is incorrect.");
    }

    return deletePersonalData(userId);
}

// IDeletion.deletePersonalData(userId)
async function deletePersonalData(userId) {
    return transaction(async client => {
        const closedReports = await deletionModel.clearReports(client, userId);
        await deletionModel.deleteNotifications(client, userId);
        await deletionModel.anonymiseUser(client, userId);

        await governance.audit.logAction({
            actorId: userId,
            action: "account.delete",
            entityType: "user",
            entityId: userId,
            details: { closedReports }
        }, client);

        return { closedReports };
    });
}

module.exports = {
    requestDeletion,
    deletePersonalData
};
