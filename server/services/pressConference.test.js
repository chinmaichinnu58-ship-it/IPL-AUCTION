import { describe, it, expect } from "vitest";
const { createSession, publicSnapshot, QUESTION_SECONDS } = require("./pressConference");

describe("Top 3 Franchise Spotlight", () => {
  it("selects the three highest-priced purchases and interviews each franchise once", () => {
    const session = createSession({
      roomId: "ROOM1",
      setName: "BAT1",
      rankedSales: [
        { playerName: "Player A", teamName: "RCB", soldPrice: 90000000 },
        { playerName: "Player B", teamName: "MI", soldPrice: 120000000 },
        { playerName: "Player C", teamName: "RCB", soldPrice: 80000000 },
        { playerName: "Player D", teamName: "CSK", soldPrice: 70000000 },
        { playerName: "Player E", teamName: "GT", soldPrice: 60000000 }
      ]
    });
    expect(session.franchises.map(item => item.teamName)).toEqual(["MI", "RCB"]);
    expect(session.franchises[1].purchases).toHaveLength(2);
    expect(session.franchises[0].questions).toHaveLength(3);
    expect(session.questionSeconds).toBe(QUESTION_SECONDS);
    expect(publicSnapshot(session).currentTeam).toBe("MI");
  });

  it("returns no interview when the set has no sold purchases", () => {
    expect(createSession({ roomId: "ROOM1", setName: "BAT1", rankedSales: [] })).toBeNull();
  });
});
