import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { captureBidState, acceptValidatedBid, acceptBidWithHistory, clearCompletedBidOperation } = require("./bidAcceptance");
const { settleExpiredAuction } = require("./expiredAuctionSettlement");
const AuctionState = require("../models/AuctionState");
const { safeToClose } = require("../controllers/auctionLifecycle.controller");
const now = new Date("2026-01-01T00:00:00Z");

function fixture() {
  const state = {
    roomId: "TEST", activePlayerId: "p1", currentIndex: 0, unsoldCurrentIndex: 0,
    currentBid: 0, leadingTeam: "None", auctionStarted: true, isPaused: false,
    rtmState: null, timerStatus: "ACTIVE", deadlineAt: new Date(+now + 6000)
  };
  const model = {
    async findOneAndUpdate(filter, update) {
      for (const [key, value] of Object.entries(filter)) {
        if (key === "deadlineAt") {
          if (!(state.deadlineAt > value.$gt)) return null;
        } else if (value?.$ne !== undefined) {
          if (state[key] === value.$ne) return null;
        } else if (value?.$in) {
          if (!value.$in.includes(state[key])) return null;
        } else if (state[key] !== value) return null;
      }
      Object.assign(state, update.$set);
      return { ...state };
    },
    findOne() { return { lean: async () => ({ ...state }) }; },
    async updateOne(filter, update) {
      if (filter.roomId !== state.roomId || filter.bidOperationId !== state.bidOperationId) return { matchedCount: 0 };
      Object.assign(state, update.$set);
      return { matchedCount: 1 };
    }
  };
  const snapshot = () => captureBidState("TEST", state, "p1");
  const bid = (team, expected = snapshot(), at = now, amount = 2000000) =>
    acceptValidatedBid(model, expected, {
      newBid: amount, teamName: team, timerLimit: 6,
      deadlineAt: new Date(+now + 12000), operationId: team
    }, 20, at);
  return { state, model, snapshot, bid };
}

describe("auction phase one bid concurrency", () => {
  for (const teams of [["A", "B"], ["A", "B", "C"]]) {
    it(`accepts one of ${teams.length} simultaneous bids`, async () => {
      const f = fixture();
      const expected = f.snapshot();
      const results = await Promise.all(teams.map(team => f.bid(team, expected)));
      expect(results.filter(r => r.accepted)).toHaveLength(1);
      expect(f.state.leadingTeam).toBe("A");
      expect(results.filter(r => !r.accepted).every(r => r.nextBid === 4000000)).toBe(true);
    });
  }
  it("revalidates a conflict against the new bid on retry", async () => {
    const f = fixture();
    const old = f.snapshot();
    await f.bid("A", old);
    expect((await f.bid("B", old)).accepted).toBe(false);
    expect((await f.bid("B", f.snapshot(), now, 2000000)).accepted).toBe(false);
    expect((await f.bid("B", f.snapshot(), now, 4000000)).accepted).toBe(true);
    expect(f.state.leadingTeam).toBe("B");
  });
  it("rejects a bid at the exact deadline", async () => {
    const f = fixture();
    expect((await f.bid("A", f.snapshot(), f.state.deadlineAt)).accepted).toBe(false);
    expect(f.state.currentBid).toBe(0);
  });
  it("clears only the corresponding committed operation", async () => {
    const f = fixture();
    await f.bid("A");
    await f.bid("B", f.snapshot(), now, 4000000);
    expect(await clearCompletedBidOperation(f.model, "TEST", "A")).toBe(false);
    expect(f.state.bidOperationId).toBe("B");
    expect(await clearCompletedBidOperation(f.model, "TEST", "B")).toBe(true);
    expect(f.state.bidOperationId).toBeNull();
  });
});

describe("auction completion and expiry dispatch", () => {
  it("allows completion after a committed bid receipt is reconciled, while blocking active bids", async () => {
    const update = vi.spyOn(AuctionState, "updateOne").mockResolvedValue({ matchedCount: 1 });
    try {
      expect(await safeToClose("TEST", { currentBid: 2000000, leadingTeam: "A" }, { bidOperationId: "A" })).toBe(false);
      expect(update).not.toHaveBeenCalled();
      expect(await safeToClose("TEST", { currentBid: 0, leadingTeam: "None" }, {
        timerStatus: "RESOLVED", bidOperationId: "A"
      })).toBe(true);
      expect(update).toHaveBeenCalledWith({ roomId: "TEST", bidOperationId: "A" }, { $set: { bidOperationId: null } });
    } finally { update.mockRestore(); }
  });
  it("dispatches ordinary settlement without a connected client", async () => {
    const markSold = vi.fn(async (_req, res) => res.json({ success: true }));
    const markUnsold = vi.fn(async (_req, res) => res.json({ success: true }));
    const controller = { markSold, markUnsold };
    await settleExpiredAuction(controller, {}, { roomId: "TEST", playerId: "p1", teamName: "A", amount: 2000000 });
    await settleExpiredAuction(controller, {}, { roomId: "TEST", playerId: "p2", amount: 0 });
    expect(markSold.mock.calls[0][0].body.playerId).toBe("p1");
    expect(markUnsold.mock.calls[0][0].body.playerId).toBe("p2");
  });
  it("surfaces a rejected duplicate or failed settlement for recovery", async () => {
    const controller = { markSold: async (_req, res) => res.status(409).json({ message: "Already resolving" }) };
    await expect(settleExpiredAuction(controller, {}, {
      roomId: "TEST", playerId: "p1", teamName: "A", amount: 2000000
    })).rejects.toThrow("Already resolving");
  });
});

// Explicit opt-in only. Each run uses a unique database, never the application database.
describe.skipIf(!process.env.AUCTION_TEST_MONGO_URI)("isolated Mongo bid integration", () => {
  it("rolls back bid state when history fails and commits both on success", async () => {
    const mongoose = require("mongoose");
    const Bid = require("../models/Bid");
    const connection = await mongoose.createConnection(process.env.AUCTION_TEST_MONGO_URI, {
      dbName: `auction_history_test_${randomUUID().replaceAll("-", "")}`
    }).asPromise();
    try {
      const State = connection.model("AuctionState", AuctionState.schema);
      const History = connection.model("Bid", Bid.schema);
      await State.create({ roomId: "TEST", activePlayerId: "p1", auctionStarted: true,
        timerStatus: "ACTIVE", deadlineAt: new Date(Date.now() + 60000) });
      const expected = captureBidState("TEST", {}, "p1");
      const accepted = { newBid: 2000000, teamName: "A", timerLimit: 6,
        deadlineAt: new Date(Date.now() + 60000), operationId: "op1" };
      const start = () => connection.startSession();
      await expect(acceptBidWithHistory(State, { create: async () => { throw new Error("interrupted"); } },
        expected, accepted, 20, "Player", start)).rejects.toThrow("interrupted");
      expect((await State.findOne({ roomId: "TEST" }).lean()).currentBid).toBe(0);
      expect((await acceptBidWithHistory(State, History, expected, accepted, 20, "Player", start)).accepted).toBe(true);
      expect(await History.countDocuments({ roomId: "TEST", operationId: "op1" })).toBe(1);
    } finally {
      await connection.dropDatabase();
      await connection.close();
    }
  });
  it("arbitrates concurrent updates and rejects the deadline", async () => {
    const mongoose = require("mongoose");
    const connection = await mongoose.createConnection(process.env.AUCTION_TEST_MONGO_URI, {
      dbName: `auction_phase1_test_${randomUUID().replaceAll("-", "")}`
    }).asPromise();
    try {
      const Model = connection.model("AuctionState", AuctionState.schema);
      await Model.create({ roomId: "TEST", activePlayerId: "p1", auctionStarted: true,
        timerStatus: "ACTIVE", deadlineAt: new Date(+now + 6000) });
      const expected = captureBidState("TEST", {}, "p1");
      const results = await Promise.all(["A", "B", "C"].map(teamName =>
        acceptValidatedBid(Model, expected, { newBid: 2000000, teamName, timerLimit: 6,
          deadlineAt: new Date(+now + 12000), operationId: teamName }, 20, now)));
      expect(results.filter(r => r.accepted)).toHaveLength(1);
      const state = await Model.findOne({ roomId: "TEST" }).lean();
      const deadline = state.deadlineAt;
      expect((await acceptValidatedBid(Model, captureBidState("TEST", state, "p1"), {
        newBid: 4000000, teamName: "D", timerLimit: 6, deadlineAt: deadline, operationId: "D"
      }, 20, deadline)).accepted).toBe(false);
    } finally {
      await connection.dropDatabase();
      await connection.close();
    }
  });
});
