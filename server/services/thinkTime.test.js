import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { THINK_TIME_MS, THINK_TIME_WINDOW_MS, buildThinkTimeFilter, buildThinkTimeUpdate, extendThinkTime } = require("./thinkTime.js");

describe("Think Time extension", () => {
  it("adds exactly four seconds to the persisted deadline", () => {
    const now = new Date("2026-11-10T10:00:00.000Z");
    const deadlineAt = new Date("2026-11-10T10:00:02.000Z");
    const update = buildThinkTimeUpdate({ playerId: "p1", teamName: "MI", deadlineAt, now });
    expect(THINK_TIME_MS).toBe(4000);
    expect(update.$set.deadlineAt.getTime() - deadlineAt.getTime()).toBe(4000);
    expect(update.$push.thinkTimeUses).toMatchObject({ playerId: "p1", teamName: "MI" });
    expect(update.$set.timeLeft).toBe(6);
  });

  it("requires the same live player, bid state, deadline, and unused franchise slot", () => {
    const now = new Date("2026-11-10T10:00:00.000Z");
    const deadlineAt = new Date("2026-11-10T10:00:02.000Z");
    expect(buildThinkTimeFilter({ roomId: "r1", playerId: "p1", currentBid: 10, leadingTeam: "CSK", deadlineAt, teamName: "MI" }, now)).toMatchObject({
      roomId: "r1", activePlayerId: "p1", currentBid: 10, leadingTeam: "CSK",
      deadlineAt: { $eq: deadlineAt, $gt: now }, auctionStarted: true,
      isPaused: { $ne: true }, timerStatus: { $in: ["ACTIVE", null] },
      thinkTimeUses: { $not: { $elemMatch: { playerId: "p1", teamName: "MI" } } }
    });
  });

  it("accepts only the final one to three seconds on the authoritative clock", async () => {
    const now = new Date("2026-11-10T10:00:00.000Z");
    const buildModel = deadlineAt => ({
      findOne: () => ({ select: () => ({ lean: async () => ({ roomId: 'r1', activePlayerId: 'p1', currentBid: 0, leadingTeam: 'None', deadlineAt, auctionStarted: true, isPaused: false, rtmState: null, timerStatus: 'ACTIVE', thinkTimeUses: [] }) }) }),
      findOneAndUpdate: async () => ({ extended: true })
    });
    expect(THINK_TIME_WINDOW_MS).toBe(3000);
    await expect(extendThinkTime(buildModel(new Date(now.getTime() + 1000)), { roomId: 'r1', playerId: 'p1' }, 'MI', now)).resolves.toEqual({ extended: true });
    await expect(extendThinkTime(buildModel(new Date(now.getTime() + 2000)), { roomId: 'r1', playerId: 'p1' }, 'MI', now)).resolves.toEqual({ extended: true });
    await expect(extendThinkTime(buildModel(new Date(now.getTime() + 3000)), { roomId: 'r1', playerId: 'p1' }, 'MI', now)).resolves.toEqual({ extended: true });
    await expect(extendThinkTime(buildModel(new Date(now.getTime() + 4000)), { roomId: 'r1', playerId: 'p1' }, 'MI', now)).resolves.toBeNull();
    await expect(extendThinkTime(buildModel(now), { roomId: 'r1', playerId: 'p1' }, 'MI', now)).resolves.toBeNull();
  });
});
