import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { chooseBotRetentions } = require("./aiBotRetention.js");

describe("AI bot retention selection", () => {
  it("selects only eligible supplied players within custom retention limits and validates prices", () => {
    const players = [
      ...Array.from({ length: 6 }, (_, i) => ({ name: `Capped ${i}`, country: "India", cappedStatus: "Capped", role: "BATTER", historicalRetentionPrice: 100_000_000 - i })),
      ...Array.from({ length: 3 }, (_, i) => ({ name: `Uncapped ${i}`, country: "India", cappedStatus: "Uncapped", role: "BOWLER", historicalRetentionPrice: 10 - i })),
      { name: "Foreign uncapped", country: "Australia", cappedStatus: "Uncapped", role: "BATTER", historicalRetentionPrice: 999_000_000 }
    ];
    const result = chooseBotRetentions(players);
    expect(result.validation.valid).toBe(true);
    expect(result.players).toHaveLength(6);
    expect(result.players.filter(player => player.cappedStatus === "Capped")).toHaveLength(4);
    expect(result.players.filter(player => player.cappedStatus === "Uncapped")).toHaveLength(2);
    expect(result.players.some(player => player.country === "Australia")).toBe(false);
    expect(result.validation.budget.totalDeduction).toBeGreaterThan(0);
  });

  it("does not fabricate missing identity or eligibility fields", () => {
    const result = chooseBotRetentions([{ name: "Unknown", country: "India" }, { country: "India", cappedStatus: "Capped" }]);
    expect(result.players).toHaveLength(0);
    expect(result.validation.valid).toBe(true);
  });
});
