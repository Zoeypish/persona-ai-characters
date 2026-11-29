// GET /api/v1/me — the creator behind this API key, their characters and upload allowance.
// GET /api/v1/templates (rewritten here as ?action=templates) — Persona's templates. No key needed.
const { Persona, apiKey, send, handler, ApiError } = require("../_lib/persona");
module.exports = handler(async (req, res) => {
  if (req.method !== "GET") throw new ApiError(405, "Use GET.", "method");
  if ((req.query || {}).action === "templates") {
    res.setHeader("Cache-Control", "public, max-age=3600");
    return send(res, 200, Persona.templates());
  }
  send(res, 200, await Persona.me(apiKey(req)));
});
