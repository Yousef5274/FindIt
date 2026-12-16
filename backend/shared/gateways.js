// IPushGW and IEmailGW: the outside services that deliver push messages and
// emails. FindIt has no push / email provider account, so by default they only
// log what would be sent (and stay quiet in tests). Plug a provider in here
// (e.g. Firebase Cloud Messaging, an SMTP server) without changing any service.
const quiet = () => process.env.NODE_ENV === "test";

async function sendPush(user, notification) {
    if (process.env.PUSH_ENABLED !== "true") {
        return false; // no push provider: the caller falls back to email (FR 8.x)
    }

    if (!quiet()) console.log(`[push] to ${user.id}: ${notification.title}`);
    return true;
}

async function sendEmail(user, subject, text) {
    if (!quiet()) console.log(`[email] to user ${user.id}: ${subject}${text ? " - " + text.slice(0, 80) : ""}`);
    return true;
}

module.exports = {
    sendPush,
    sendEmail
};
