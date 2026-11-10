import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const AuctionRoom = require("../models/AuctionRoom.js");
const { createRoomSessionMiddleware, hashSessionToken } = require("./sessionAuth.js");

function response() {
  return { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}

describe("host-protected AI lobby actions", () => {
  afterEach(() => vi.restoreAllMocks());

  it("allows only a valid host room session", async () => {
    const token = "host-session-token";
    vi.spyOn(AuctionRoom, "findOne").mockReturnValue({ lean: async () => ({ teams: [{ teamName: "MI", userId: "Host", userType: "HOST", sessionToken: hashSessionToken(token) }] }) });
    const middleware = createRoomSessionMiddleware({ hostOnly: true });
    const req = { params: { roomId: "R123" }, body: {}, get(name) { return ({ "x-team-name": "MI", "x-manager-name": "Host", "x-session-token": token })[name.toLowerCase()]; } };
    const res = response();
    let nextCalled = false;
    await middleware(req, res, () => { nextCalled = true; });
    expect(nextCalled).toBe(true);
    expect(req.roomMembership.userType).toBe("HOST");
  });

  it("rejects a valid manager session from host-only bot assignment", async () => {
    const token = "manager-session-token";
    vi.spyOn(AuctionRoom, "findOne").mockReturnValue({ lean: async () => ({ teams: [{ teamName: "MI", userId: "Manager", userType: "MANAGER", sessionToken: hashSessionToken(token) }] }) });
    const middleware = createRoomSessionMiddleware({ hostOnly: true });
    const req = { params: { roomId: "R123" }, body: {}, get(name) { return ({ "x-team-name": "MI", "x-manager-name": "Manager", "x-session-token": token })[name.toLowerCase()]; } };
    const res = response();
    let nextCalled = false;
    await middleware(req, res, () => { nextCalled = true; });
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(403);
  });
});
