import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { acceptBidState, acceptBidWithHistory, buildBidStateFilter, buildBidStateUpdate } = require("./bidAcceptance.js");

describe("atomic bid state acceptance", () => {
  it("matches the live player and all versioned auction state before accepting", () => {
    const now = new Date("2026-11-10T10:00:00Z");
    expect(buildBidStateFilter({ roomId: "r1", currentBid: 2, leadingTeam: "A", currentIndex: 3, unsoldCurrentIndex: 1, playerId: "p1" }, now)).toEqual({
      roomId: "r1", currentBid: 2, leadingTeam: "A", currentIndex: 3, unsoldCurrentIndex: 1,
      activePlayerId: "p1", auctionStarted: true, isPaused: { $ne: true }, rtmState: null,
      timerStatus: { $in: ["ACTIVE", null] },
      deadlineAt: { $gt: now }
    });
  });

  it("writes the accepted bid with a unique operation id and renewed timer", () => {
    const deadline = new Date("2026-11-10T10:00:20Z");
    expect(buildBidStateUpdate({ newBid: 2.2, teamName: "B", timerLimit: 20, deadlineAt: deadline, operationId: "op1" })).toEqual({
      $set: { currentBid: 2.2, leadingTeam: "B", timerLimit: 20, timeLeft: 20, deadlineAt: deadline, bidOperationId: "op1", timerStatus: "ACTIVE" }
    });
  });

  it("uses one conditional database update", async () => {
    const findOneAndUpdate = vi.fn().mockResolvedValue({ currentBid: 2.2 });
    const model = { findOneAndUpdate };
    await expect(acceptBidState(model, { roomId: "r1", currentBid: 2, leadingTeam: "A", currentIndex: 3, unsoldCurrentIndex: 1, playerId: "p1" }, {
      newBid: 2.2, teamName: "B", timerLimit: 20, deadlineAt: new Date("2026-11-10T10:00:20Z"), operationId: "op1"
    }, new Date("2026-11-10T10:00:00Z"))).resolves.toEqual({ currentBid: 2.2 });
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(findOneAndUpdate.mock.calls[0][2]).toEqual({ new: true });
  });

  it("records accepted bids in the same transaction and closes the session on failure", async () => {
    const session = { withTransaction: async work => work(), endSession: vi.fn() };
    const state = { findOneAndUpdate: vi.fn().mockResolvedValue({ currentBid: 2000000 }) };
    const history = { create: vi.fn().mockRejectedValue(new Error("history unavailable")) };
    await expect(acceptBidWithHistory(state, history, {
      roomId: "r1", playerId: "p1", currentBid: 0, leadingTeam: "None"
    }, {
      newBid: 2000000, teamName: "A", timerLimit: 6, deadlineAt: new Date(), operationId: "op1"
    }, 20, "Player", async () => session)).rejects.toThrow("history unavailable");
    expect(state.findOneAndUpdate.mock.calls[0][2].session).toBe(session);
    expect(history.create).toHaveBeenCalledWith([expect.objectContaining({
      roomId: "r1", playerId: "p1", playerName: "Player", amount: 2000000, operationId: "op1"
    })], { session });
    expect(session.endSession).toHaveBeenCalledOnce();
  });
});
