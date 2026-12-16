const multer = require("multer");

// 404 for any /api path no service handles.
function notFoundHandler(req, res) {
    res.status(404).json({
        success: false,
        message: "The requested API endpoint does not exist."
    });
}

// Turns every thrown error into one JSON shape: { success: false, message, errors? }.
// Express 5 forwards errors from async handlers here automatically.
// eslint-disable-next-line no-unused-vars
function errorHandler(error, req, res, next) {
    let status = error.status || error.statusCode || 500;
    let message = error.message;

    if (error instanceof multer.MulterError) {
        status = 400;
        message = error.code === "LIMIT_FILE_SIZE"
            ? "The file is too large (photos 5 MB, evidence 4 MB at most)."
            : error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE"
                ? "A report cannot contain more than 5 images."
                : error.message;
    } else if (error.type === "entity.parse.failed") {
        status = 400;
        message = "The request body is not valid JSON.";
    } else if (["22P02", "22007", "22008"].includes(error.code)) {
        // PostgreSQL: invalid input syntax, e.g. a malformed UUID, date or time
        status = 400;
        message = "Invalid identifier or value.";
    } else if (error.code === "23503") {
        // foreign key: e.g. a category that does not exist
        status = 400;
        message = error.constraint === "reports_category_fkey"
            ? "Unknown category."
            : "A referenced record does not exist.";
    } else if (error.code === "23514") {
        // check constraint: a value outside the allowed list
        status = 400;
        message = "A value is not allowed.";
    } else if (error.code === "23505") {
        status = 409;
        message = "This record already exists.";
    }

    if (status >= 500) {
        console.error("API ERROR:", error);

        if (process.env.NODE_ENV !== "development") {
            message = "Internal server error.";
        }
    }

    res.status(status).json({
        success: false,
        message,
        ...(error.details ? { errors: error.details } : {})
    });
}

module.exports = {
    notFoundHandler,
    errorHandler
};
