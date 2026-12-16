// Token Manager - implements IToken (FR 13.3, 13.4, 14.4).
// Each party gets a QR token that changes every 60 seconds (like an
// authenticator app): HMAC(secret, minute). A screenshot is useless a minute later.
//   owner's token  is scanned by the finder (in person / safe zone) or an officer
//   finder's token is scanned by the owner or an officer
// An officer scanning the owner's token must also check a university or
// government ID (FR 14.4). When every needed token is scanned, the case closes.
const crypto = require("crypto");
const handoverModel = require("../handover.model");
const closureManager = require("../closure/closure.manager");
const governance = require("../../governance");
const { decrypt } = require("../../../shared/crypto");
const { transaction } = require("../../../shared/database");
const { badRequest, forbidden, notFound } = require("../../../shared/errors");

const STEP_MS = 60 * 1000;
const PREFIX = "FI1";

function codeFor(secret, step) {
    return crypto.createHmac("sha256", secret).update(String(step)).digest("hex").slice(0, 10).toUpperCase();
}

const currentStep = () => Math.floor(Date.now() / STEP_MS);

// IToken.issueToken(claimId, userId) -> { token, party, expiresAt }
async function issueToken(user, handoverId) {
    const handover = await handoverModel.findHandover(handoverId);

    if (!handover) {
        throw notFound("Handover not found.");
    }

    const party = handover.owner_id === user.id ? "owner" : handover.finder_id === user.id ? "finder" : null;

    if (!party) {
        throw forbidden("Only the owner and the finder have a handover code.");
    }

    if (handover.status !== "pending" || new Date(handover.expires_at) <= Date.now()) {
        throw badRequest(handover.status === "pending" ? "This handover has expired." : `This handover is ${handover.status}.`);
    }

    const secret = decrypt(party === "owner" ? handover.owner_secret : handover.finder_secret);
    const step = currentStep();

    return {
        token: `${PREFIX}.${handover.id}.${party[0]}.${codeFor(secret, step)}`,
        party,
        alreadyScanned: Boolean(party === "owner" ? handover.owner_scanned_at : handover.finder_scanned_at),
        expiresAt: new Date((step + 1) * STEP_MS).toISOString(),
        refreshSeconds: 60
    };
}

function parse(raw) {
    const parts = String(raw || "").trim().split(".");

    if (parts.length !== 4 || parts[0] !== PREFIX || !["o", "f"].includes(parts[2]) || !/^[0-9A-F]{10}$/i.test(parts[3])) {
        throw badRequest("This is not a FindIt handover code.");
    }

    if (!/^[0-9a-f-]{36}$/i.test(parts[1])) {
        throw badRequest("This is not a FindIt handover code.");
    }

    return { handoverId: parts[1], party: parts[2] === "o" ? "owner" : "finder", code: parts[3].toUpperCase() };
}

function validCode(secret, code) {
    const step = currentStep();
    // accept this minute and the previous one (the QR was shown seconds before the minute changed)
    return [step, step - 1].some(s => crypto.timingSafeEqual(Buffer.from(codeFor(secret, s)), Buffer.from(code)));
}

// IToken.scanToken(code) - body: { code, idChecked? }
async function scanToken(scanner, body = {}) {
    const { handoverId, party, code } = parse(body.code);
    const staff = governance.roles.hasRole(scanner, "guard");

    const result = await transaction(async client => {
        const handover = await handoverModel.findHandover(handoverId, client, { lock: true });

        if (!handover) {
            throw notFound("Handover not found.");
        }

        if (handover.status !== "pending") {
            throw badRequest(`This handover is already ${handover.status}.`);
        }

        if (new Date(handover.expires_at) <= Date.now()) {
            throw badRequest("This handover has expired (48 hours). The item went back to matching.");
        }

        const tokenOwner = party === "owner" ? handover.owner_id : handover.finder_id;

        if (!tokenOwner) {
            throw badRequest("This handover has no finder code.");
        }

        if (tokenOwner === scanner.id) {
            throw badRequest("You cannot scan your own code.");
        }

        // who may scan whose code
        const scannerIsOtherParty = party === "owner" ? handover.finder_id === scanner.id : handover.owner_id === scanner.id;

        if (!scannerIsOtherParty && !staff) {
            throw forbidden("Only the other party or a security officer can scan this code.");
        }

        if (party === "owner" && handover.method === "desk" && !staff) {
            throw forbidden("Desk handovers are confirmed by a security officer.");
        }

        if (staff && party === "owner" && body.idChecked !== true) {
            throw badRequest("Check the owner's university or government ID first, then confirm it.");
        }

        const secret = decrypt(party === "owner" ? handover.owner_secret : handover.finder_secret);

        if (!validCode(secret, code)) {
            await governance.audit.logAction({
                actorId: scanner.id, action: "handover.scan_invalid", entityType: "handover", entityId: handoverId,
                details: { party }
            }, client);
            throw badRequest("This code has expired or is not valid. Ask them to refresh it.");
        }

        const scans = await handoverModel.markScanned(client, handoverId, party, staff ? scanner.id : null, staff && body.idChecked === true);

        await governance.audit.logAction({
            actorId: scanner.id, action: "handover.scan", entityType: "handover", entityId: handoverId,
            details: { party, idChecked: staff && body.idChecked === true }
        }, client);

        const complete = scans.owner_scanned_at && (!scans.finder_id || scans.finder_scanned_at);

        if (complete) {
            await closureManager.completeHandover(handover, scanner, client);
        }

        return {
            scanned: party,
            completed: Boolean(complete),
            waitingFor: complete ? null : !scans.owner_scanned_at ? "owner" : "finder",
            itemName: handover.item_name,
            claimId: handover.claim_id,
            reportId: handover.report_id,
            ownerId: handover.owner_id,
            finderId: handover.finder_id
        };
    });

    if (result.completed) {
        await closureManager.afterCompletion(result);
    }

    const { ownerId: _o, finderId: _f, reportId: _r, ...answer } = result;
    return answer;
}

module.exports = {
    issueToken,
    scanToken,
    codeFor
};
