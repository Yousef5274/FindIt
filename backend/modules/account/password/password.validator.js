// Input rules for "Forgot password".
const { body } = require("express-validator");
const { strongPassword } = require("../login/login.validator");

const email = body("email")
    .trim()
    .notEmpty()
    .withMessage("Email is required.")
    .isEmail()
    .withMessage("Please provide a valid email.")
    .normalizeEmail();

const forgotValidator = [email];

const deskCodeValidator = [email];

const resetValidator = [
    email,

    body("code")
        .trim()
        .matches(/^\d{6}$/)
        .withMessage("The code has 6 digits."),

    strongPassword("newPassword")
];

module.exports = {
    forgotValidator,
    deskCodeValidator,
    resetValidator
};
