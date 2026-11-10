import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { PROFILES, TEAM_STRATEGIES, decideBid } = require("./aiAuctionManager.js");
const { nextBidAmount } = require("./bidRules.js");

const star = { name: "Verified Star", basePrice: 200, country: "India", role: "BATTER", cappedStatus: "Capped", stats: { matches: 200, runs: 5000, strikeRate: 140, average: 35 } };

describe("AI Auction Manager strategy", () => {
  it("assigns each franchise its own configured strategy", () => {
    expect(new Set(Object.values(TEAM_STRATEGIES)).size).toBe(10);
    expect(Object.keys(PROFILES)).toHaveLength(10);
  });

  it("uses the existing minimum bid increment and can compete above ₹20 Cr for a justified star", () => {
    const team = { teamName: "MI", purse: 1_250_000_000, maxSquadSize: 25, squad: [] };
    const first = decideBid({ team, player: star, currentBid: 0, leadingTeam: "None", minimumBid: nextBidAmount(0, star.basePrice), profileName: TEAM_STRATEGIES.MI, edition: "2025-mega" });
    expect(first.shouldBid).toBe(true);
    expect(first.maximumBid).toBeGreaterThan(200_000_000);
    const next = decideBid({ team, player: star, currentBid: 200_000_000, leadingTeam: "CSK", minimumBid: nextBidAmount(200_000_000, star.basePrice), profileName: TEAM_STRATEGIES.MI });
    expect(next.bid).toBe(210_000_000);
  });

  it("reserves purse for the minimum squad and never makes an unaffordable bid", () => {
    const team = { teamName: "RR", purse: 21_000_000, maxSquadSize: 25, squad: Array.from({ length: 17 }, () => ({ role: "BATTER", country: "India" })) };
    const decision = decideBid({ team, player: { ...star, basePrice: 200 }, currentBid: 0, leadingTeam: "None", minimumBid: 20_000_000, profileName: TEAM_STRATEGIES.RR });
    expect(decision.shouldBid).toBe(false);
    expect(decision.maximumBid).toBeLessThan(20_000_000);
  });

  it("stops bidding at 25 players and when overseas limit is reached", () => {
    const full = { teamName: "CSK", purse: 1_000_000_000, maxSquadSize: 25, squad: Array.from({ length: 25 }, () => ({ country: "India", role: "BATTER" })) };
    expect(decideBid({ team: full, player: star, minimumBid: 20_000_000, profileName: TEAM_STRATEGIES.CSK }).shouldBid).toBe(false);
    const overseasLimited = { ...full, squad: Array.from({ length: 10 }, () => ({ country: "Australia", role: "BATTER" })), overseasCount: 8 };
    expect(decideBid({ team: overseasLimited, player: { ...star, country: "Australia" }, minimumBid: 20_000_000, profileName: TEAM_STRATEGIES.CSK }).shouldBid).toBe(false);
  });

  it("does not bid twice as the current leader", () => {
    const team = { teamName: "MI", purse: 1_000_000_000, maxSquadSize: 25, squad: [] };
    expect(decideBid({ team, player: star, currentBid: 20_000_000, leadingTeam: "MI", minimumBid: 22_000_000, profileName: TEAM_STRATEGIES.MI }).shouldBid).toBe(false);
  });
});
