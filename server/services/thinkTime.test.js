import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { THINK_TIME_MS, buildThinkTimeFilter, buildThinkTimeUpdate } = require("./thinkTime.js");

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
});
