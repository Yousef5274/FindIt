// Shared by the Lost Report and Found Report components:
// reads the report form from a request body and checks it.
//   FR 3.1 / 4.1  category, colour, brand, description (Arabic or English)
//   FR 3.3 / 4.2  place (building, floor, map pin) and time window
//   FR 3.5        a lost report needs a category and either a photo or a
//                 description of at least 10 characters
//   FR 4.1        a found report needs 1 to 5 photos, a category and a description
// Works for JSON and for multipart/form-data (where every value is a string).
const { badRequest } = require("../../shared/errors");

const MAX_PHOTOS = 5;
const MIN_DESCRIPTION = 10;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const text = value => (typeof value === "string" ? value.trim() : "");
const optionalText = value => text(value) || null;

function readNumber(value, min, max, label) {
    if (value === undefined || value === null || value === "") {
        return null;
    }

    const number = Number(value);

    if (!Number.isFinite(number) || number < min || number > max) {
        throw badRequest(`${label} must be a number between ${min} and ${max}.`);
    }

    return number;
}

function checkTimes(timeFrom, timeTo) {
    for (const time of [timeFrom, timeTo]) {
        if (time && !TIME.test(time)) {
            throw badRequest("Times must use the HH:MM format.");
        }
    }

    if (timeFrom && timeTo && timeFrom > timeTo) {
        throw badRequest("The time window must start before it ends.");
    }
}

function checkDate(eventDate) {
    if (!DATE.test(eventDate) || Number.isNaN(Date.parse(eventDate))) {
        throw badRequest("Event date must use the YYYY-MM-DD format.");
    }

    // allow "today" in any time zone
    if (Date.parse(eventDate) > Date.now() + 24 * 60 * 60 * 1000) {
        throw badRequest("Event date cannot be in the future.");
    }
}

// type: "lost" | "found"; photoCount: photos sent with the report
function readReportForm(body = {}, { type, photoCount = 0 }) {
    const form = {
        itemName: text(body.itemName),
        category: text(body.category),
        color: optionalText(body.color),
        brand: optionalText(body.brand),
        description: text(body.description),
        location: text(body.location),
        building: optionalText(body.building),
        floor: optionalText(body.floor),
        latitude: readNumber(body.latitude, -90, 90, "Latitude"),
        longitude: readNumber(body.longitude, -180, 180, "Longitude"),
        eventDate: text(body.eventDate),
        timeFrom: optionalText(body.timeFrom),
        timeTo: optionalText(body.timeTo)
    };

    if (!form.category) {
        throw badRequest("Category is required.");
    }

    if (!form.itemName || !form.location || !form.eventDate) {
        throw badRequest("Item name, location and event date are required.");
    }

    if (photoCount > MAX_PHOTOS) {
        throw badRequest(`A report cannot contain more than ${MAX_PHOTOS} images.`);
    }

    if (type === "lost" && photoCount === 0 && form.description.length < MIN_DESCRIPTION) {
        throw badRequest(
            `Add a photo or a description of at least ${MIN_DESCRIPTION} characters.`
        );
    }

    if (type === "found") {
        if (photoCount < 1) {
            throw badRequest("A found report needs 1 to 5 photos.");
        }

        if (form.description.length < MIN_DESCRIPTION) {
            throw badRequest(`Description must contain at least ${MIN_DESCRIPTION} characters.`);
        }
    }

    checkDate(form.eventDate);
    checkTimes(form.timeFrom, form.timeTo);

    return form;
}

module.exports = {
    MAX_PHOTOS,
    MIN_DESCRIPTION,
    readReportForm,
    readNumber,
    checkTimes,
    checkDate
};
