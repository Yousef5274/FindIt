// Profile Manager - implements IProfile (FR 2.1 - 2.3).
// Requires IReward for the badges shown on the profile.
const profileModel = require("./profile.model");
const governance = require("../../governance");
const reward = require("../../reward");
const { ifImplemented } = require("../../../shared/optional");
const { badRequest, conflict, notFound } = require("../../../shared/errors");
const { STUDENT_ID } = require("../login/login.validator");

const ALERT_MODES = ["push", "in_app", "email"];

// IProfile.viewProfile(userId) - FR 2.1: display name, faculty, reputation points (+ badges)
async function viewProfile(userId) {
    const profile = await profileModel.findOwnProfile(userId);

    if (!profile) {
        throw notFound("User not found.");
    }

    return {
        ...profile,
        badges: await ifImplemented(reward.badge.badgesOf, [userId], [])
    };
}

// FR 2.3: what another user may see - first name and faculty only.
async function publicProfile(userId) {
    const profile = await profileModel.findPublicProfile(userId);

    if (!profile) {
        throw notFound("User not found.");
    }

    return profile;
}

// IProfile.editProfile(userId, changes) - FR 2.2: display name, faculty, alert preferences
async function editProfile(userId, body = {}) {
    const changes = {};

    if (body.displayName !== undefined) {
        const name = String(body.displayName).trim();
        if (name.length < 1 || name.length > 80) {
            throw badRequest("Display name must be between 1 and 80 characters.");
        }
        changes.displayName = name;
    }

    if (body.faculty !== undefined) {
        const faculty = String(body.faculty).trim();
        if (faculty.length > 100) {
            throw badRequest("Faculty name is too long.");
        }
        changes.faculty = faculty;
    }

    if (body.alertMode !== undefined) {
        if (!ALERT_MODES.includes(body.alertMode)) {
            throw badRequest("Alert mode must be push, in_app or email.");
        }
        changes.alertMode = body.alertMode;
    }

    if (body.dailyDigest !== undefined) {
        if (typeof body.dailyDigest !== "boolean") {
            throw badRequest("dailyDigest must be true or false.");
        }
        changes.dailyDigest = body.dailyDigest;
    }

    const before = await profileModel.findOwnProfile(userId);

    // Student ID (used by "Forgot password"): saved once, then fixed.
    if (body.studentId !== undefined && body.studentId !== null && String(body.studentId).trim() !== "") {
        const studentId = String(body.studentId).trim().toUpperCase();

        if (!STUDENT_ID.test(studentId)) {
            throw badRequest("Student ID must be 4-20 letters, numbers or dashes.");
        }

        if (before?.student_id && before.student_id !== studentId) {
            throw badRequest("Your student ID is already saved. To change it, ask the security desk.");
        }

        if (!before?.student_id) {
            if (await profileModel.studentIdTaken(studentId, userId)) {
                throw conflict("Another account already uses this student ID.");
            }
            changes.studentId = studentId;
        }
    }

    if (!Object.keys(changes).length) {
        throw badRequest("Nothing to update.");
    }

    const after = await profileModel.updateProfile(userId, changes);

    if (!after) {
        throw notFound("User not found.");
    }

    const fields = ["display_name", "faculty", "alert_mode", "daily_digest", "student_id"];
    const pick = row => Object.fromEntries(fields.map(field => [field, row[field]]));

    await governance.audit.logAction({
        actorId: userId,
        action: "profile.update",
        entityType: "user",
        entityId: userId,
        before: pick(before),
        after: pick(after)
    });

    return after;
}

module.exports = {
    viewProfile,
    publicProfile,
    editProfile
};
