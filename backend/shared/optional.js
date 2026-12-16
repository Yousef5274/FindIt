// Calls an operation of another service that may not be built yet.
// While it is still a stub (501), the call is skipped and `fallback` is returned,
// so e.g. the Report Service already calls IMatch.startMatching and matching
// starts working the day the Match Service is built.
const { NotImplementedError } = require("./errors");

async function ifImplemented(operation, args = [], fallback = null) {
    try {
        return await operation(...args);
    } catch (error) {
        if (error instanceof NotImplementedError) {
            return fallback;
        }

        throw error;
    }
}

module.exports = {
    ifImplemented
};
