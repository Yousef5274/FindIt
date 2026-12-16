// Intake Manager - implements IIntake (FR 14.1, 14.3).
//   14.1 an officer logs a handed-in item with photo, category and shelf location
//   14.2 it gets a printable tamper-evident label (Label Manager)
//   14.3 open lost reports are searched at once and shown to the officer
// A desk item is a found report (custody at_desk) + a desk_items row, so it
// goes through the same photo checks, privacy blur and matching.
const intakeModel = require("./intake.model");
const labelManager = require("../label/label.manager");
const report = require("../../report");
const match = require("../../match");
const governance = require("../../governance");
const { badRequest, notFound } = require("../../../shared/errors");

const SHELF = /^[A-Za-z0-9 ._/-]{1,50}$/;

function readShelf(value) {
    const shelf = typeof value === "string" ? value.trim() : "";

    if (!SHELF.test(shelf)) {
        throw badRequest("Shelf location is required (e.g. Shelf A-3), up to 50 letters and numbers.");
    }

    return shelf;
}

// IIntake.logItem(officerId, form) - multipart form + 1 to 5 photos
async function logItem(officer, body = {}, files = []) {
    let shelf;

    try {
        shelf = readShelf(body.shelf);
    } catch (error) {
        await Promise.all(files.map(file => require("fs").promises.unlink(file.path).catch(() => {})));
        throw error;
    }

    let deskItem;

    const found = await report.foundReport.createFoundReport(officer.id, {
        ...body,
        custody: "at_desk",
        location: body.location || "Security desk",
        eventDate: body.eventDate || new Date().toISOString().slice(0, 10)
    }, files, {
        afterSave: async (saved, client) => {
            deskItem = await intakeModel.insertDeskItem(client, {
                reportId: saved.id,
                labelCode: labelManager.createLabel(),
                shelf,
                officerId: officer.id
            });

            await governance.audit.logAction({
                actorId: officer.id,
                action: "desk.intake",
                entityType: "desk_item",
                entityId: deskItem.id,
                details: { label: deskItem.label_code, shelf }
            }, client);
        }
    });

    // FR 14.3: matching already ran when the report was saved - show the results
    const matches = await match.ranking.topMatches(officer, found.id);

    return {
        item: { ...deskItem, report_id: found.id, item_name: found.item_name, category: found.category, images: found.images },
        label: labelManager.printLabel({ ...deskItem, item_name: found.item_name, category: found.category, logged_by_name: officer.fullName }),
        matches
    };
}

const PAGE_SIZE = 30;

async function listItems(params = {}) {
    const page = Math.max(parseInt(params.page, 10) || 1, 1);
    const status = params.status || null;

    if (status && !["stored", "released", "donated", "disposed"].includes(status)) {
        throw badRequest("Unknown status.");
    }

    const rows = await intakeModel.listItems({
        status,
        search: params.search?.trim() || null,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE
    });
    const total = rows[0]?.total || 0;

    return { items: rows.map(({ total: _t, ...row }) => row), page, pageSize: PAGE_SIZE, total, totalPages: Math.ceil(total / PAGE_SIZE) };
}

// IIntake.shelfLocation(itemId) - the item, its shelf and the lost reports that match it.
async function shelfLocation(officer, deskItemIdOrLabel) {
    const item = await intakeModel.findItem(deskItemIdOrLabel);

    if (!item) {
        throw notFound("Desk item not found.");
    }

    return {
        item,
        label: labelManager.printLabel(item),
        matches: await match.ranking.topMatches(officer, item.report_id)
    };
}

async function moveItem(officer, deskItemId, value) {
    const shelf = readShelf(value);
    const before = await intakeModel.findItem(deskItemId);

    if (!before) {
        throw notFound("Desk item not found.");
    }

    const updated = await intakeModel.setShelf(before.id, shelf);

    if (!updated) {
        throw badRequest("Only stored items can be moved.");
    }

    await governance.audit.logAction({
        actorId: officer.id,
        action: "desk.move",
        entityType: "desk_item",
        entityId: before.id,
        before: { shelf_location: before.shelf_location },
        after: { shelf_location: shelf }
    });

    return updated;
}

module.exports = {
    logItem,
    listItems,
    shelfLocation,
    moveItem
};
