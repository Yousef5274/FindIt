// Work that continues after the response is sent (e.g. reading text on photos).
// On a normal server it just runs. On Vercel a function may be frozen as soon
// as it answers, so the work is handed to waitUntil, which keeps it alive.
const { onVercel } = require("./env");

function runAfterResponse(label, task) {
    const promise = new Promise(resolve => setImmediate(resolve))
        .then(task)
        .catch(error => console.error(`${label} failed:`, error.message));

    if (onVercel) {
        try {
            require("@vercel/functions").waitUntil(promise);
        } catch (error) {
            console.error("waitUntil unavailable:", error.message);
        }
    }

    return promise;
}

module.exports = {
    runAfterResponse
};
