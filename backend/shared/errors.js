// Errors that carry an HTTP status. Managers throw them; the error handler
// turns them into a JSON response, so controllers stay short.
class HttpError extends Error {
    constructor(status, message, details) {
        super(message);
        this.name = "HttpError";
        this.status = status;
        this.details = details;
    }
}

// Thrown by interface operations that are designed but not built yet.
class NotImplementedError extends HttpError {
    constructor(operation) {
        super(501, `${operation} is not implemented yet.`);
        this.name = "NotImplementedError";
    }
}

module.exports = {
    HttpError,
    NotImplementedError,
    badRequest: (message, details) => new HttpError(400, message, details),
    unauthorized: (message = "Authentication required.") => new HttpError(401, message),
    forbidden: (message = "Access denied.") => new HttpError(403, message),
    notFound: (message = "Not found.") => new HttpError(404, message),
    conflict: (message) => new HttpError(409, message)
};
