// Login Controller: HTTP endpoints for ILogin.
const loginManager = require("./login.manager");

async function register(req, res) {
    const { user, token } = await loginManager.register(req.body);

    res.status(201).json({
        success: true,
        message: "Account created successfully.",
        token,
        user
    });
}

async function logIn(req, res) {
    const { user, token } = await loginManager.logIn(req.body);

    res.status(200).json({
        success: true,
        message: "Login successful.",
        token,
        user
    });
}

async function logOut(req, res) {
    await loginManager.logOut(req.user);

    res.status(200).json({
        success: true,
        message: "Logged out."
    });
}

async function forgotPassword(req, res) {
    await loginManager.resetForgottenPassword(req.body, req.ip);

    res.status(200).json({
        success: true,
        message: "Password changed. Sign in with your new password."
    });
}

module.exports = {
    register,
    logIn,
    logOut,
    forgotPassword
};
