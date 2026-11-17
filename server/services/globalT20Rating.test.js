import { describe, expect, it } from "vitest";
import ratingModule from "./globalT20Rating.js";
import franchiseModule from "./franchiseRating.js";

const { ratePlayer, ratingBand } = ratingModule.default || ratingModule;
const { rateFranchise } = franchiseModule.default || franchiseModule;

describe("manual overall ratings", () => {
  it("uses the supplied manual score exactly and does not create category scores", () => {
    const result = ratePlayer({
      canonicalPlayerId: "player-1",
      playerName: "Manual Player",
      role: "BATTER",
      overall: 83,
      statistics: { matches: 100, runs: 5000, wickets: 0 }
    });
    expect(result.ratings).toEqual({ overall: 83 });
    expect(result.status).toBe("MANUAL");
    expect(result.statistics.runs).toBe(5000);
  });

  it("does not invent a rating when no manual score exists", () => {
    const result = ratePlayer({ canonicalPlayerId: "player-2", playerName: "Unrated", overall: null });
    expect(result.ratings.overall).toBeNull();
    expect(result.status).toBe("UNRATED");
    expect(ratingBand(null)).toBe("Unrated");
  });

  it("preserves a manually assigned zero as a real score", () => {
    const result = ratePlayer({ canonicalPlayerId: "player-3", playerName: "Zero Score", overall: 0 });
    expect(result.ratings.overall).toBe(0);
    expect(result.status).toBe("MANUAL");
  });

  it("aggregates franchise strength only from manual overall scores", () => {
    const result = rateFranchise([
      { playerName: "A", isOverseas: false, rating: { ratings: { overall: 80 } } },
      { playerName: "B", isOverseas: false, rating: { ratings: { overall: 60 } } }
    ]);
    expect(result.overallFranchiseRating).toBe(70);
    expect(result.averagePlayerRating).toBe(70);
    expect(result).not.toHaveProperty("battingStrength");
    expect(result).not.toHaveProperty("bowlingStrength");
    expect(result).not.toHaveProperty("fieldingStrength");
  });

  it("ranks franchises by the average of every valid rated squad player", () => {
    const result = rateFranchise([
      { playerName: "Elite", isOverseas: false, rating: { ratings: { overall: 100 } } },
      { playerName: "Depth", isOverseas: false, rating: { ratings: { overall: 60 } } },
      { playerName: "Unrated", isOverseas: false, rating: { ratings: { overall: null } } }
    ]);
    expect(result.overallFranchiseRating).toBe(80);
    expect(result.averagePlayerRating).toBe(80);
    expect(result.ratedPlayers).toBe(2);
  });
});
