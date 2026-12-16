// Deletion Controller: HTTP endpoint for IDeletion.
const deletionManager = require("./deletion.manager");

async function deleteMyAccount(req, res) {
    await deletionManager.requestDeletion(req.user.id, req.body?.password);

    res.status(200).json({
        success: true,
        message: "Your account and personal data have been deleted."
    });
}

module.exports = {
    deleteMyAccount
};
