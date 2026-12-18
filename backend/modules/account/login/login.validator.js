// Input rules for register, log in and "Forgot password" (FR 1.1).
const { body } = require("express-validator");

// The rules for a new password (sign-up and "Forgot password").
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

const email = () => body("email")
    .trim()
    .notEmpty()
    .withMessage("Email is required.")
    .isEmail()
    .withMessage("Please provide a valid email.")
    .normalizeEmail();

// University student ID: 4-20 letters, numbers or dashes, kept in capitals.
const STUDENT_ID = /^[A-Z0-9-]{4,20}$/;
const studentId = () => body("studentId")
    .customSanitizer(value => String(value ?? "").trim().toUpperCase())
    .notEmpty()
    .withMessage("Student ID is required.")
    .matches(STUDENT_ID)
    .withMessage("Student ID must be 4-20 letters, numbers or dashes.");

const registerValidator = [
    body("fullName")
        .trim()
        .notEmpty()
        .withMessage("Full name is required.")
        .isLength({ min: 3, max: 150 })
        .withMessage("Name must be between 3 and 150 characters."),

    email(),

    strongPassword("password"),

    studentId(),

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
    email(),

    body("password")
        .notEmpty()
        .withMessage("Password is required.")
];

const forgotPasswordValidator = [
    email(),
    studentId(),
    strongPassword("newPassword")
];

module.exports = {
    STUDENT_ID,
    registerValidator,
    loginValidator,
    forgotPasswordValidator
};
