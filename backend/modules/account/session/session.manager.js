// Session Manager - implements ISession (internal to the Account Service).
// FR 1.4 Lock account, FR 1.5 End session.
// A session is a signed JWT. Every request also checks the account in the
// database, so logout, lockout, deletion and staff inactivity end it at once.
const jwt = require("jsonwebtoken");
const sessionModel = require("./session.model");
const { unauthorized, forbidden } = require("../../../shared/errors");

const MAX_FAILED_LOGINS = 5;       // FR 1.4
const LOCK_MINUTES = 15;           // FR 1.4
const STAFF_IDLE_MINUTES = 30;     // FR 1.5
const STAFF_ROLES = ["guard", "supervisor"];

// ISession.startSession(user) -> token
async function startSession(user) {
    const version = await sessionModel.startActivity(user.id);

    return jwt.sign(
        { id: user.id, email: user.email, role: user.role, sv: version },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
    );
}

// Checks a token and returns the signed-in user, or throws 401 / 403.
async function verifySession(token) {
    let decoded;

    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
        throw unauthorized(
            error.name === "TokenExpiredError" ? "Token expired." : "Invalid token."
        );
    }

    const user = await sessionModel.findSessionUser(decoded.id);

    if (!user || !user.is_active) {
        throw unauthorized("User not found or account is inactive.");
    }

    // Logged out (or all sessions ended) after this token was issued.
    if (decoded.sv !== user.session_version) {
        throw unauthorized("Session ended. Please sign in again.");
    }

    if (user.review_locked) {
        throw forbidden("This account is locked pending a security review.");
    }

    // FR 1.5: a security-dashboard session ends after 30 minutes without activity.
    if (STAFF_ROLES.includes(user.role) && user.last_active_at) {
        const idleMinutes = (Date.now() - new Date(user.last_active_at).getTime()) / 60000;

        if (idleMinutes > STAFF_IDLE_MINUTES) {
            throw unauthorized(
                `Your session ended after ${STAFF_IDLE_MINUTES} minutes of inactivity. Please sign in again.`
            );
        }
    }

    await sessionModel.touch(user.id);

    return {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        role: user.role,
        isVerified: user.is_verified
    };
}

// ISession.recordFailure(email) -> { locked, lockedUntil } or null for an unknown email
async function recordFailure(email) {
    const result = await sessionModel.recordFailure(email, MAX_FAILED_LOGINS, LOCK_MINUTES);

    return result && {
        userId: result.id,
        locked: result.locked === true,
        lockedUntil: result.locked_until
    };
}

// Ends every session of the user (logout, account deletion).
async function endSessions(userId) {
    await sessionModel.revokeSessions(userId);
}

module.exports = {
    LOCK_MINUTES,
    startSession,
    verifySession,
    recordFailure,
    endSessions
};
