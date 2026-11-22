// Backward-compatible entrypoint.
// The active auction server lives in index.js. Keeping this shim prevents
// older Render start commands ("node server/server.js") from launching the
// legacy server, which does not contain the current RTM/press-conference logic.
require("./index.js");
