/**
 * Classifies whether an Axios/fetch error represents an expected transient
 * transport disconnection (offline browser, socket/server restart, or aborted
 * request) as opposed to a genuine API error response or unexpected failure.
 */
export function isExpectedNetworkDisconnect(error, isOnline = typeof navigator !== "undefined" ? navigator.onLine : true) {
  if (!error || typeof error !== "object") return false;
  if (error.response) return false;
  if (isOnline === false) return true;

  const code = String(error.code || "");
  const name = String(error.name || "");
  const message = String(error.message || "");

  return (
    code === "ERR_NETWORK" ||
    code === "ECONNABORTED" ||
    code === "ERR_CANCELED" ||
    name === "CanceledError" ||
    message === "Network Error"
  );
}

/**
 * Extracts a validated array of room team records from an `/auction-summary` response.
 * Throws an explicit Error if the server returned an unexpected or malformed shape.
 */
export function extractTeamsSummaryPayload(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object") {
    if (Array.isArray(payload.teams)) return payload.teams;
    if (Array.isArray(payload.data)) return payload.data;
  }
  throw new Error("Malformed room teams response payload");
}
