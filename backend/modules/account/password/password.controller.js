// Password Controller: HTTP endpoints for "Forgot password".
const passwordManager = require("./password.manager");

async function forgotPassword(req, res) {
    const { emailEnabled, minutes } = await passwordManager.requestEmailCode(req.body, req.ip);

    res.status(200).json({
        success: true,
        emailEnabled,
        message: emailEnabled
            ? `If an account uses this email, a 6-digit code is on its way (valid ${minutes} minutes). No email? Get a code at the security desk.`
            : "Email codes are not available right now. Get a code at the security desk (bring your student ID)."
    });
}

async function issueDeskCode(req, res) {
    const result = await passwordManager.issueDeskCode(req.user, req.body, req.ip);

    res.status(201).json({
        success: true,
        message: `Reset code created. It works for ${result.minutes} minutes.`,
        ...result
    });
}

async function resetPassword(req, res) {
    await passwordManager.resetPassword(req.body, req.ip);

    res.status(200).json({
        success: true,
        message: "Password changed. Sign in with your new password."
    });
}

module.exports = {
    forgotPassword,
    issueDeskCode,
    resetPassword
};
