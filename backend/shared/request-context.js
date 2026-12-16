// Per-request context (the client's IP address), readable anywhere during that
// request without passing it through every function. Used by the audit log.
const { AsyncLocalStorage } = require("async_hooks");

const storage = new AsyncLocalStorage();

// Express middleware: starts a context for each request.
function requestContext(req, res, next) {
    storage.run({ ip: req.ip }, next);
}

function current() {
    return storage.getStore() || {};
}

module.exports = {
    requestContext,
    current
};
