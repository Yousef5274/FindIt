// Password Manager - "Forgot password" (extends ILogin).
// A student proves they own the account with a one-time 6-digit code that
//   - is emailed to the university address (when an email provider is set up), or
//   - is created at the security desk by a guard / supervisor after an ID check.
// A code is valid 15 minutes and dies after 5 wrong tries. Only an HMAC of it is stored.
// A reset ends every session of the account and clears any sign-in lock.
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const passwordModel = require("./password.model");
const governance = require("../../governance");
const gateways = require("../../../shared/gateways");
const { badRequest, forbidden, notFound } = require("../../../shared/errors");

const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const EMAIL_RESEND_SECONDS = 60;   // one emailed code per minute per account

// Which accounts each staff role may create a desk code for.
// A guard only helps students, so a guard can never take over a staff account.
const DESK_CAN_RESET = {
    guard: ["student"],
    supervisor: ["student", "guard", "supervisor"]
};

const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, "0");

// Tied to the account, so a code copied to another account is worthless.
const hashCode = (userId, code) =>
    crypto.createHmac("sha256", process.env.JWT_SECRET).update(`password-reset:${userId}:${code}`).digest("hex");

function sameHash(a, b) {
    const x = Buffer.from(a, "hex");
    const y = Buffer.from(b, "hex");
    return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const canReset = account =>
    account && account.is_active && !account.review_locked && !account.deletion_requested_at;

const WRONG_CODE = "The code is wrong or has expired. Ask for a new code.";

// POST /auth/forgot-password - always the same answer, so nobody can find out
// which emails have an account. The answer says whether email codes exist at all.
async function requestEmailCode({ email }, ipAddress) {
    const emailEnabled = gateways.emailConfigured();
    const account = await passwordModel.findAccount(email);
    let result = "sent";

    if (!emailEnabled) {
        result = "email not set up";
    } else if (!account) {
        result = "unknown email";
    } else if (!canReset(account)) {
        result = "account cannot be reset";
    } else {
        const since = await passwordModel.secondsSinceLastCode(account.id, "email");

        if (since !== null && since < EMAIL_RESEND_SECONDS) {
            result = "too soon";
        } else {
            const code = newCode();

            await passwordModel.createCode({
                userId: account.id,
                codeHash: hashCode(account.id, code),
                channel: "email",
                minutes: CODE_MINUTES
            });

            const sent = await gateways.sendEmail(
                account,
                "Your FindIt password reset code",
                `Hello ${account.display_name || account.full_name},\n\n` +
                `Your FindIt password reset code is ${code}.\n` +
                `It works for ${CODE_MINUTES} minutes. Enter it on the "Forgot password" page.\n\n` +
                `If you did not ask for this, ignore this email: your password stays the same.`
            );

            if (!sent) result = "email failed";
        }
    }

    await governance.audit.logAction({
        actorId: account?.id || null,
        action: "auth.reset_requested",
        entityType: "user",
        entityId: account?.id || null,
        details: account ? { channel: "email", result } : { channel: "email", email, result },
        ipAddress
    });

    return { emailEnabled, minutes: CODE_MINUTES };
}

// POST /auth/reset-codes (guard / supervisor) - the desk checked the student's ID.
// The code is shown once, to the staff member, who reads it out to the student.
async function issueDeskCode(staff, { email }, ipAddress) {
    const account = await passwordModel.findAccount(email);

    if (!account) {
        throw notFound("No FindIt account uses this email.");
    }

    if (account.id === staff.id) {
        throw forbidden("You cannot create a reset code for your own account. Ask a supervisor.");
    }

    if (!(DESK_CAN_RESET[staff.role] || []).includes(account.role)) {
        throw forbidden(`A ${staff.role === "guard" ? "security officer" : staff.role} cannot reset a ${account.role} account. Ask a supervisor.`);
    }

    if (!account.is_active || account.deletion_requested_at) {
        throw badRequest("This account is disabled or being deleted, so its password cannot be reset.");
    }

    if (account.review_locked) {
        throw badRequest("This account is locked for a security review. A supervisor must unlock it first (Staff & access).");
    }

    const code = newCode();
    const saved = await passwordModel.createCode({
        userId: account.id,
        codeHash: hashCode(account.id, code),
        channel: "desk",
        issuedBy: staff.id,
        minutes: CODE_MINUTES
    });

    await governance.audit.logAction({
        actorId: staff.id,
        action: "auth.reset_code_issued",
        entityType: "user",
        entityId: account.id,
        details: { channel: "desk", role: account.role },
        ipAddress
    });

    return {
        code,
        expiresAt: saved.expires_at,
        minutes: CODE_MINUTES,
        user: { fullName: account.full_name, email: account.email, role: account.role }
    };
}

// POST /auth/reset-password - email + code + new password.
async function resetPassword({ email, code, newPassword }, ipAddress) {
    const account = await passwordModel.findAccount(email);

    // unknown email or a blocked account: the same answer as a wrong code
    if (!canReset(account)) {
        throw badRequest(WRONG_CODE);
    }

    const live = await passwordModel.findLiveCodes(account.id, MAX_ATTEMPTS);
    const given = hashCode(account.id, code);
    const match = live.find(row => sameHash(row.code_hash, given));

    if (!match) {
        if (!live.length) {
            throw badRequest(WRONG_CODE);
        }

        const attempts = await passwordModel.recordWrongCode(live.map(row => row.id));
        const left = MAX_ATTEMPTS - attempts;

        await governance.audit.logAction({
            actorId: account.id,
            action: "auth.reset_failed",
            entityType: "user",
            entityId: account.id,
            details: { triesLeft: Math.max(0, left) },
            ipAddress
        });

        throw badRequest(left > 0
            ? `The code is wrong. ${left} ${left === 1 ? "try" : "tries"} left.`
            : "Too many wrong tries. This code no longer works: ask for a new code.");
    }

    const done = await passwordModel.resetPassword({
        userId: account.id,
        codeId: match.id,
        passwordHash: await bcrypt.hash(newPassword, 12)
    });

    if (!done) {
        throw badRequest(WRONG_CODE);
    }

    await governance.audit.logAction({
        actorId: account.id,
        action: "auth.password_reset",
        entityType: "user",
        entityId: account.id,
        details: { channel: match.channel },
        ipAddress
    });
}

module.exports = {
    CODE_MINUTES,
    MAX_ATTEMPTS,
    requestEmailCode,
    issueDeskCode,
    resetPassword
};
