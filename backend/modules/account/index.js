// =====================================================================
// SS1 Account Service - Ahmed Mohamed
// Provides IAccount = ILogin + IProfile + IDeletion (port IAccess)
// Requires IReward, ISSO (replaced by university-email sign-up)
// Components: Login Manager, Session Manager, Profile Manager, Deletion Manager
// =====================================================================
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const validate = require("../../shared/middleware/validate");
const { authenticate } = require("./session/session.middleware");
const { registerValidator, loginValidator, forgotPasswordValidator } = require("./login/login.validator");
const loginController = require("./login/login.controller");
const profileController = require("./profile/profile.controller");
const deletionController = require("./deletion/deletion.controller");

const router = express.Router();

router.post("/auth/register", registerValidator, validate, loginController.register);
router.post("/auth/login", loginValidator, validate, loginController.logIn);
router.post("/auth/logout", authenticate, loginController.logOut);

// "Forgot password": email + student ID + new password. Few tries per address.
const forgotLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.RESET_RATE_LIMIT) || 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, message: "Too many password reset attempts. Please wait 15 minutes." }
});
router.post("/auth/forgot-password", forgotLimit, forgotPasswordValidator, validate, loginController.forgotPassword);

router.get("/auth/me", authenticate, profileController.viewMyProfile);
router.patch("/auth/me", authenticate, profileController.editMyProfile);
router.delete("/auth/me", authenticate, deletionController.deleteMyAccount);

router.get("/users/:id", authenticate, profileController.viewPublicProfile);

module.exports = {
    name: "Account Service",
    router,

    // What other services may use (the service's provided interface)
    authenticate,
    login: require("./login/login.manager"),
    session: require("./session/session.manager"),
    profile: require("./profile/profile.manager"),
    deletion: require("./deletion/deletion.manager")
};
