// authenticate: every protected route uses this. It reads "Authorization: Bearer <token>"
// and puts the signed-in user on req.user.
const sessionManager = require("./session.manager");
const { unauthorized } = require("../../../shared/errors");

async function authenticate(req, res, next) {
    const header = req.headers.authorization || "";

    if (!header.startsWith("Bearer ")) {
        throw unauthorized();
    }

    req.user = await sessionManager.verifySession(header.slice(7));
    next();
}

module.exports = {
    authenticate
};
