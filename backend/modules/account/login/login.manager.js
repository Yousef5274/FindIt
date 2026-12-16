// Login Manager - implements ILogin (FR 1.1 - 1.4).
// University SSO is not available to the project, so students sign up with
// their university email and a password; only the university domain is accepted.
const bcrypt = require("bcryptjs");
const loginModel = require("./login.model");
const sessionManager = require("../session/session.manager");
const governance = require("../../governance");
const { badRequest, conflict, unauthorized, forbidden, HttpError } = require("../../../shared/errors");

function universityDomain() {
    return (process.env.UNIVERSITY_EMAIL_DOMAIN || "aiu.edu.eg").toLowerCase();
}

// FR 1.2: accepts name@aiu.edu.eg and sub-domains such as name@student.aiu.edu.eg
function isUniversityEmail(email) {
    const domain = universityDomain();
    const host = String(email).toLowerCase().split("@")[1] || "";

    return host === domain || host.endsWith(`.${domain}`);
}

function withoutSecrets(user) {
    const { password_hash: _h, is_active: _a, locked_until: _l, is_locked: _k, review_locked: _r, ...safe } = user;
    return safe;
}

// FR 1.1, 1.2 - new students only; staff roles are given by a supervisor (FR 20.1).
async function register({ fullName, email, password, phone, faculty }) {
    if (!isUniversityEmail(email)) {
        throw badRequest(`Please use your university email (@${universityDomain()}).`);
    }

    if (await loginModel.emailExists(email)) {
        throw conflict("An account with this email already exists.");
    }

    const user = await loginModel.createUser({
        fullName: fullName.trim(),
        displayName: fullName.trim().split(/\s+/)[0],
        email,
        passwordHash: await bcrypt.hash(password, 12),
        phone,
        faculty
    });

    await governance.audit.logAction({
        actorId: user.id,
        action: "auth.register",
        entityType: "user",
        entityId: user.id
    });

    return {
        user,
        token: await sessionManager.startSession(user)
    };
}

function lockedError(lockedUntil) {
    const minutes = Math.max(1, Math.ceil((new Date(lockedUntil) - Date.now()) / 60000));
    return new HttpError(
        423,
        `Too many failed sign-in attempts. Your account is locked for ${minutes} more minute${minutes === 1 ? "" : "s"}.`
    );
}

// ILogin.logIn(credentials) -> session
async function logIn({ email, password }) {
    const user = await loginModel.findByEmail(email);

    if (!user) {
        await governance.audit.logAction({
            action: "auth.login_failed",
            entityType: "user",
            details: { email, reason: "unknown email" }
        });
        throw unauthorized("Invalid email or password.");
    }

    if (user.is_locked) {
        throw lockedError(user.locked_until);
    }

    if (!user.is_active) {
        throw forbidden("This account has been disabled.");
    }

    if (user.review_locked) {
        throw forbidden("This account is locked pending a security review.");
    }

    if (!(await bcrypt.compare(password, user.password_hash))) {
        const failure = await sessionManager.recordFailure(email);

        await governance.audit.logAction({
            actorId: user.id,
            action: failure.locked ? "auth.account_locked" : "auth.login_failed",
            entityType: "user",
            entityId: user.id,
            details: { reason: "wrong password" }
        });

        if (failure.locked) {
            throw lockedError(failure.lockedUntil);
        }

        throw unauthorized("Invalid email or password.");
    }

    const token = await sessionManager.startSession(user);

    await governance.audit.logAction({
        actorId: user.id,
        action: "auth.login",
        entityType: "user",
        entityId: user.id
    });

    return { user: withoutSecrets(user), token };
}

// ILogin.logOut(session) - FR 1.3: ends the session on the server too.
async function logOut(user) {
    await sessionManager.endSessions(user.id);

    await governance.audit.logAction({
        actorId: user.id,
        action: "auth.logout",
        entityType: "user",
        entityId: user.id
    });
}

module.exports = {
    isUniversityEmail,
    register,
    logIn,
    logOut
};
