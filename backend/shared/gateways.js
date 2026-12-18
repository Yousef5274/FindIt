// IPushGW and IEmailGW: the outside services that deliver push messages and
// emails. FindIt has no push provider account, so push only logs what would be sent
// (and stays quiet in tests). Email is really sent when an email provider is set up:
//   RESEND_API_KEY  the API key of a Resend account (resend.com, free tier)
//   EMAIL_FROM      the sender, e.g. "FindIt <no-reply@your-domain>"
// Without them, emails are only logged (subject only, never the text).
const quiet = () => process.env.NODE_ENV === "test";

async function sendPush(user, notification) {
    if (process.env.PUSH_ENABLED !== "true") {
        return false; // no push provider: the caller falls back to email (FR 8.x)
    }

    if (!quiet()) console.log(`[push] to ${user.id}: ${notification.title}`);
    return true;
}

// True when emails really leave the system (an email provider is configured).
function emailConfigured() {
    return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

// Returns true if the email was handed to the provider, false otherwise.
// `user` needs an `email` to be really sent; callers that only know the id are logged.
async function sendEmail(user, subject, text) {
    if (!emailConfigured() || !user.email) {
        if (!quiet()) console.log(`[email] to user ${user.id}: ${subject} (not sent: no email provider)`);
        return false;
    }

    try {
        const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                from: process.env.EMAIL_FROM,
                to: [user.email],
                subject,
                text: text || subject
            }),
            signal: AbortSignal.timeout(10000)
        });

        if (!response.ok) {
            console.error(`[email] to user ${user.id}: provider answered ${response.status}`);
            return false;
        }

        if (!quiet()) console.log(`[email] to user ${user.id}: ${subject} (sent)`);
        return true;
    } catch (error) {
        console.error(`[email] to user ${user.id}: ${error.message}`);
        return false;
    }
}

module.exports = {
    sendPush,
    emailConfigured,
    sendEmail
};
