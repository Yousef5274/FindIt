// Handover Plan Manager - implements IHandoverPlan (FR 13.1, 13.2).
//   13.1 owner and finder choose: security desk, a designated safe zone or in person
//   13.2 high-value items (ID, wallet, device): desk or safe zone only
// Items at the desk (or logged by an officer) are always collected at the desk.
const crypto = require("crypto");
const handoverModel = require("../handover.model");
const message = require("../../message");
const governance = require("../../governance");
const { encrypt } = require("../../../shared/crypto");
const { badRequest, forbidden, notFound } = require("../../../shared/errors");

const METHODS = ["desk", "safe_zone", "in_person"];
const SAFE_ZONES = ["Main Gate Security Office", "Library Entrance (CCTV)", "Student Affairs Lobby"];
const DESK = "Security desk";

const newSecret = () => encrypt(crypto.randomBytes(32).toString("hex"));

function allowedMethods(handover) {
    if (!handover.finder_id) return ["desk"];
    return handover.is_high_value ? ["desk", "safe_zone"] : METHODS;
}

// Called when a claim is approved (inside that transaction).
async function createHandover({ claimId, reportId, ownerId, finderId, highValue }, client) {
    const method = !finderId ? "desk" : highValue ? "safe_zone" : "in_person";

    return handoverModel.insertHandover(client, {
        claimId,
        reportId,
        ownerId,
        finderId,
        method,
        meetingPoint: method === "desk" ? DESK : method === "safe_zone" ? SAFE_ZONES[0] : null,
        ownerSecret: newSecret(),
        finderSecret: finderId ? newSecret() : null
    });
}

function roleOf(handover, user) {
    if (handover.owner_id === user.id) return "owner";
    if (handover.finder_id && handover.finder_id === user.id) return "finder";
    if (governance.roles.hasRole(user, "guard")) return "staff";
    return null;
}

async function loadFor(user, handoverId) {
    const handover = await handoverModel.findHandover(handoverId);

    if (!handover) {
        throw notFound("Handover not found.");
    }

    const role = roleOf(handover, user);

    if (!role) {
        throw forbidden("This is not your handover.");
    }

    return { handover, role };
}

// IHandoverPlan.getPlan(claimId)
async function getPlan(user, handoverId) {
    const { handover, role } = await loadFor(user, handoverId);

    return {
        id: handover.id,
        claimId: handover.claim_id,
        myRole: role,
        status: handover.status,
        itemName: handover.item_name,
        category: handover.category,
        isHighValue: handover.is_high_value,
        method: handover.method,
        meetingPoint: handover.meeting_point,
        scheduledAt: handover.scheduled_at,
        expiresAt: handover.expires_at,
        completedAt: handover.completed_at,
        finderInvolved: Boolean(handover.finder_id),
        ownerScanned: Boolean(handover.owner_scanned_at),
        finderScanned: Boolean(handover.finder_scanned_at),
        allowedMethods: allowedMethods(handover),
        safeZones: SAFE_ZONES,
        // where the item is shelved: staff only
        ...(role === "staff" ? { labelCode: handover.label_code, shelfLocation: handover.shelf_location } : {})
    };
}

// IHandoverPlan.chooseMethod(claimId, method)
async function chooseMethod(user, handoverId, body = {}) {
    const { handover, role } = await loadFor(user, handoverId);

    if (role === "staff") {
        throw forbidden("The owner and the finder choose the handover method.");
    }

    if (handover.status !== "pending") {
        throw badRequest(`This handover is already ${handover.status}.`);
    }

    const method = body.method;

    if (!METHODS.includes(method)) {
        throw badRequest("Method must be desk, safe_zone or in_person.");
    }

    if (!allowedMethods(handover).includes(method)) {
        throw badRequest(!handover.finder_id
            ? "This item is at the security desk, so it is collected there."
            : "High-value items (IDs, wallets, devices) must be handed over at the security desk or a safe zone.");
    }

    let meetingPoint = DESK;

    if (method === "safe_zone") {
        meetingPoint = body.meetingPoint || SAFE_ZONES[0];
        if (!SAFE_ZONES.includes(meetingPoint)) {
            throw badRequest(`Choose one of the safe zones: ${SAFE_ZONES.join(", ")}.`);
        }
    } else if (method === "in_person") {
        meetingPoint = typeof body.meetingPoint === "string" ? message.masking.maskText(body.meetingPoint.trim()).slice(0, 150) || null : null;
    }

    let scheduledAt = null;
    if (body.scheduledAt) {
        scheduledAt = new Date(body.scheduledAt);
        if (Number.isNaN(scheduledAt.getTime()) || scheduledAt > new Date(handover.expires_at) || scheduledAt < Date.now() - 3600000) {
            throw badRequest("Pick a time before the handover expires (48 hours).");
        }
    }

    const updated = await handoverModel.setMethod(handoverId, method, meetingPoint, scheduledAt);

    await governance.audit.logAction({
        actorId: user.id,
        action: "handover.method",
        entityType: "handover",
        entityId: handoverId,
        before: { method: handover.method, meeting_point: handover.meeting_point },
        after: { method, meeting_point: meetingPoint }
    });

    const other = role === "owner" ? handover.finder_id : handover.owner_id;
    if (other) {
        await message.notification.notify(other, {
            title: "Handover plan updated",
            message: `The ${role} chose: ${method.replace("_", " ")}${meetingPoint ? ` (${meetingPoint})` : ""}.`,
            type: "handover_plan",
            reportId: handover.report_id
        });
    }

    return updated;
}

async function myHandovers(user) {
    return handoverModel.listForUser(user.id);
}

async function deskHandovers() {
    return handoverModel.listForDesk();
}

module.exports = {
    METHODS,
    SAFE_ZONES,
    createHandover,
    getPlan,
    chooseMethod,
    myHandovers,
    deskHandovers,
    roleOf
};
