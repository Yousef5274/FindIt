// Profile Controller: HTTP endpoints for IProfile.
const profileManager = require("./profile.manager");

async function viewMyProfile(req, res) {
    const user = await profileManager.viewProfile(req.user.id);

    res.status(200).json({
        success: true,
        user
    });
}

async function editMyProfile(req, res) {
    const user = await profileManager.editProfile(req.user.id, req.body);

    res.status(200).json({
        success: true,
        message: "Profile updated.",
        user
    });
}

async function viewPublicProfile(req, res) {
    const user = await profileManager.publicProfile(req.params.id);

    res.status(200).json({
        success: true,
        user
    });
}

module.exports = {
    viewMyProfile,
    editMyProfile,
    viewPublicProfile
};
