// Input rules for register and log in (FR 1.1).
const { body } = require("express-validator");

// The password rules for a new password (sign-up and "Forgot password").
const strongPassword = field => body(field)
    .notEmpty()
    .withMessage("Password is required.")
    .isLength({ min: 8 })
    .withMessage("Password must contain at least 8 characters.")
    .matches(/[A-Z]/)
    .withMessage("Password must contain an uppercase letter.")
    .matches(/[a-z]/)
    .withMessage("Password must contain a lowercase letter.")
    .matches(/[0-9]/)
    .withMessage("Password must contain a number.");

const registerValidator = [
    body("fullName")
        .trim()
        .notEmpty()
        .withMessage("Full name is required.")
        .isLength({ min: 3, max: 150 })
        .withMessage("Name must be between 3 and 150 characters."),

    body("email")
        .trim()
        .notEmpty()
        .withMessage("Email is required.")
        .isEmail()
        .withMessage("Please provide a valid email.")
        .normalizeEmail(),

    strongPassword("password"),

    body("phone")
        .optional({ checkFalsy: true })
        .trim()
        .isLength({ max: 30 })
        .withMessage("Phone number is too long."),

    body("faculty")
        .optional({ checkFalsy: true })
        .trim()
        .isLength({ max: 100 })
        .withMessage("Faculty name is too long.")
];

const loginValidator = [
    body("email")
        .trim()
        .notEmpty()
        .withMessage("Email is required.")
        .isEmail()
        .withMessage("Please provide a valid email.")
        .normalizeEmail(),

    body("password")
        .notEmpty()
        .withMessage("Password is required.")
];

module.exports = {
    strongPassword,
    registerValidator,
    loginValidator
};