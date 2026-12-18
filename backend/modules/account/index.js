// =====================================================================
// SS1 Account Service - Ahmed Mohamed
// Provides IAccount = ILogin + IProfile + IDeletion (port IAccess)
// Requires IReward, ISSO (replaced by university-email sign-up)
// Components: Login Manager, Session Manager, Profile Manager, Deletion Manager,
//             Password Manager ("Forgot password": emailed or security-desk reset code)
// =====================================================================
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const validate = require("../../shared/middleware/validate");
const { authenticate } = require("./session/session.middleware");
const { registerValidator, loginValidator } = require("./login/login.validator");
const loginController = require("./login/login.controller");
const profileController = require("./profile/profile.controller");
const deletionController = require("./deletion/deletion.controller");
const passwordController = require("./password/password.controller");
const { forgotValidator, deskCodeValidator, resetValidator } = require("./password/password.validator");
const { requireRole } = require("../governance/roles/roles.middleware");

const router = express.Router();

router.post("/auth/register", registerValidator, validate, loginController.register);
router.post("/auth/login", loginValidator, validate, loginController.logIn);
router.post("/auth/logout", authenticate, loginController.logOut);

// "Forgot password": few tries per address, so codes cannot be guessed.
const resetLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.RESET_RATE_LIMIT) || 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, message: "Too many password reset attempts. Please wait 15 minutes." }
});

router.post("/auth/forgot-password", resetLimit, forgotValidator, validate, passwordController.forgotPassword);
router.post("/auth/reset-password", resetLimit, resetValidator, validate, passwordController.resetPassword);
// security desk: a guard / supervisor creates a code after checking the student ID
router.post("/auth/reset-codes", authenticate, requireRole("guard"), deskCodeValidator, validate, passwordController.issueDeskCode);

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
    deletion: require("./deletion/deletion.manager"),
    password: require("./password/password.manager")
};
