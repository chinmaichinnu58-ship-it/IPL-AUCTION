import { describe, expect, it } from 'vitest';
import analysisModule from './franchiseAnalysis.js';

const {
  calculateWeightedScore,
  exitTriggerFor,
  validateCombination,
  validateAnalysis,
  validateCustomAnalysis,
  requestAnalysis,
  createSquadSnapshot
} = analysisModule.default || analysisModule;

function makeSquad({ overseas = 4, country = "India", keeper = true } = {}) {
  return Array.from({ length: 14 }, (_, index) => ({
    playerId: `p${index + 1}`,
    name: `Player ${index + 1}`,
    role: index === 0 && keeper ? "Wicketkeeper Batter" : index === 1 ? "Bowler" : "Batter",
    country: index < overseas ? "Australia" : country,
    isOverseas: index < overseas ? true : country ? country !== "India" : null,
    isWicketkeeper: index === 0 && keeper
  }));
}

function validSelection(squad = makeSquad()) {
  return { playingXI: squad.slice(0, 11).map(player => player.playerId), impactPlayerId: "p12", impactReplacesPlayerId: "p11" };
}

describe("franchise exit eligibility", () => {
  it("blocks manager exit below 18 and permits 18 through 24", () => {
    expect(() => exitTriggerFor(17)).toThrow(/at least 18/);
    expect(exitTriggerFor(18)).toBe("MANAGER");
    expect(exitTriggerFor(24)).toBe("MANAGER");
  });

  it("starts automatic exit at 25 and lets the host complete a short squad", () => {
    expect(exitTriggerFor(25)).toBe("AUTO_25");
    expect(exitTriggerFor(8, true)).toBe("HOST");
  });
});

describe("AI lineup validation", () => {
  it("accepts exactly eleven unique squad IDs and a separate Impact Player", () => {
    expect(validateCombination(makeSquad(), validSelection()).playingXI).toHaveLength(11);
  });

  it("rejects unknown and duplicate player IDs", () => {
    const squad = makeSquad();
    expect(() => validateCombination(squad, { ...validSelection(squad), playingXI: [...validSelection(squad).playingXI.slice(0, 10), "invented"] })).toThrow(/outside this squad/);
    expect(() => validateCombination(squad, { ...validSelection(squad), playingXI: [...validSelection(squad).playingXI.slice(0, 10), "p1"] })).toThrow(/exactly 11 unique/);
  });

  it("requires a verified wicketkeeper and limits the XI to four overseas players", () => {
    const noKeeper = makeSquad({ keeper: false });
    expect(() => validateCombination(noKeeper, validSelection(noKeeper))).toThrow(/wicketkeeper/);
    const fiveOverseas = makeSquad({ overseas: 5 });
    expect(() => validateCombination(fiveOverseas, validSelection(fiveOverseas))).toThrow(/four overseas/);
  });

  it("checks Impact Player eligibility against the final substitution", () => {
    const squad = makeSquad();
    expect(() => validateCombination(squad, { ...validSelection(squad), impactPlayerId: "p1" })).toThrow(/outside the Playing XI/);
    expect(() => validateCombination(squad, { ...validSelection(squad), impactPlayerId: "p12", impactReplacesPlayerId: "p14" })).toThrow(/Playing XI player/);
    const overseasBench = [...squad];
    overseasBench[11] = { ...overseasBench[11], isOverseas: true };
    expect(() => validateCombination(overseasBench, { ...validSelection(overseasBench), impactPlayerId: "p12", impactReplacesPlayerId: "p11" })).toThrow(/substitution would exceed/);
  });

  it("uses backend weights and rejects invalid scores", () => {
    const scores = { batting: 10, bowling: 8, allRounders: 6, squadBalance: 8, overseasCombination: 7, benchImpact: 9 };
    expect(calculateWeightedScore(scores)).toBe(8.2);
    expect(() => calculateWeightedScore({ ...scores, batting: 11 })).toThrow(/Invalid batting/);
  });

  it("rejects an AI score response containing untrusted IDs or invalid categories", () => {
    const squad = makeSquad();
    const valid = { ...validSelection(squad), categoryScores: { batting: 8, bowling: 8, allRounders: 8, squadBalance: 8, overseasCombination: 8, benchImpact: 8 } };
    expect(validateAnalysis(squad, valid).weightedScore).toBe(8);
    expect(() => validateAnalysis(squad, { ...valid, impactPlayerId: "unknown" })).toThrow(/outside the Playing XI/);
    expect(() => validateAnalysis(squad, { ...valid, categoryScores: { ...valid.categoryScores, batting: 12 } })).toThrow(/invalid batting/);
  });

  it("preserves the manager's exact custom selection and rejects model substitutions", () => {
    const squad = makeSquad();
    const expected = validSelection(squad);
    const result = { ...expected, categoryScores: { batting: 8, bowling: 8, allRounders: 8, squadBalance: 8, overseasCombination: 8, benchImpact: 8 } };
    expect(validateCustomAnalysis(squad, expected, result).playingXI).toEqual(expected.playingXI);
    expect(() => validateCustomAnalysis(squad, expected, { ...result, playingXI: [...expected.playingXI].reverse() })).toThrow(/changed the manager/);
  });

  it("creates repeatable legacy IDs and retains missing nationality for verification", () => {
    const team = { teamName: "CSK", edition: "2026-mini", squad: Array.from({ length: 11 }, (_, index) => ({ playerName: `Roster ${index}`, role: index === 0 ? "WK" : "Bowler", country: "India" })) };
    const first = createSquadSnapshot(team);
    const second = createSquadSnapshot(team);
    expect(first.players[0].playerId).toBe(second.players[0].playerId);
    team.squad[0].country = "";
    expect(createSquadSnapshot(team).players[0].country).toBeNull();
  });

  it("requires host verification when nationality is absent without calling a provider", async () => {
    const team = { teamName: "CSK", edition: "2026-mini", squad: Array.from({ length: 11 }, (_, index) => ({ playerName: `Roster ${index}`, role: index === 0 ? "WK" : "Bowler", country: index === 0 ? "" : "India" })) };
    const snapshot = createSquadSnapshot(team);
    await expect(requestAnalysis(snapshot.players)).rejects.toMatchObject({ code: "PLAYER_COUNTRY_MISSING" });
  });
});
