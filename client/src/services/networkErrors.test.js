import { describe, expect, it } from "vitest";
import { extractTeamsSummaryPayload, isExpectedNetworkDisconnect } from "./networkErrors";

describe("networkErrors classification", () => {
  it("treats offline or transport Network Error without HTTP response as expected transient disconnect", () => {
    expect(isExpectedNetworkDisconnect({ message: "Network Error", code: "ERR_NETWORK" }, true)).toBe(true);
    expect(isExpectedNetworkDisconnect({ message: "timeout", code: "ECONNABORTED" }, true)).toBe(true);
    expect(isExpectedNetworkDisconnect({ name: "CanceledError", code: "ERR_CANCELED" }, true)).toBe(true);
    expect(isExpectedNetworkDisconnect({ message: "Failed to fetch" }, false)).toBe(true);
  });

  it("preserves HTTP error responses and unexpected runtime errors as real failures", () => {
    expect(isExpectedNetworkDisconnect({ response: { status: 500 }, message: "Server Error", code: "ERR_NETWORK" }, true)).toBe(false);
    expect(isExpectedNetworkDisconnect({ response: { status: 404 }, message: "Not Found" }, false)).toBe(false);
    expect(isExpectedNetworkDisconnect(new TypeError("Cannot read properties of undefined"), true)).toBe(false);
    expect(isExpectedNetworkDisconnect(null, true)).toBe(false);
  });

  it("extracts valid team summary arrays and rejects malformed payloads", () => {
    expect(extractTeamsSummaryPayload([{ teamName: "CSK" }])).toEqual([{ teamName: "CSK" }]);
    expect(extractTeamsSummaryPayload({ teams: [{ teamName: "MI" }] })).toEqual([{ teamName: "MI" }]);
    expect(extractTeamsSummaryPayload({ data: [{ teamName: "RCB" }] })).toEqual([{ teamName: "RCB" }]);
    expect(() => extractTeamsSummaryPayload(null)).toThrow(/Malformed room teams/);
    expect(() => extractTeamsSummaryPayload({ ok: true })).toThrow(/Malformed room teams/);
    expect(() => extractTeamsSummaryPayload("invalid-html")).toThrow(/Malformed room teams/);
  });
});
