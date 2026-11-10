import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { buildAssignmentFilter, buildAssignmentPipeline } = require("./aiBotAssignment.js");

describe("atomic lobby AI assignment", () => {
  it("only updates a waiting unlocked room that still has a vacancy", () => {
    expect(buildAssignmentFilter("R123")).toEqual({
      roomCode: "R123", aiAssignmentsLocked: { $ne: true },
      auctionStatus: { $nin: ["EXIT_PROCESSING", "COMPLETED", "IN_PROGRESS"] },
      teams: { $elemMatch: { userId: { $in: ["", null] } } }
    });
  });

  it("fills only slots with no owner and preserves existing human assignments", () => {
    const update = buildAssignmentPipeline({ MI: "MI_AGGRESSIVE" })[0].$set.teams.$map;
    expect(update.input).toBe("$teams");
    expect(update.in.$cond[0]).toEqual({ $in: [{ $ifNull: ["$$slot.userId", ""] }, ["", null]] });
    expect(update.in.$cond[1].$mergeObjects[1]).toMatchObject({ userType: "AI", aiBot: true, sessionToken: null });
    expect(update.in.$cond[1].$mergeObjects[1].aiStrategy.$switch.branches).toEqual([
      { case: { $eq: ["$$slot.teamName", "MI"] }, then: "MI_AGGRESSIVE" }
    ]);
    expect(update.in.$cond[2]).toBe("$$slot");
  });
});
