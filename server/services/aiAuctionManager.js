const { nextBidAmount } = require("./bidRules");
const { nationality } = require("./squadIdentity");

const PROFILES = Object.freeze({
  CSK_BALANCED: { bidMultiplier: 5.4, urgency: 1, waitMs: 1120, label: "Value builder" },
  MI_AGGRESSIVE: { bidMultiplier: 6.5, urgency: 1.18, waitMs: 700, label: "Aggressive contender" },
  RCB_BATTER_FOCUS: { bidMultiplier: 5.8, urgency: 1.08, waitMs: 900, focus: "batting", label: "Top order first" },
  KKR_SPIN_FOCUS: { bidMultiplier: 5.65, urgency: 1, waitMs: 1000, focus: "bowling", label: "Spin and balance" },
  DC_PACE_FOCUS: { bidMultiplier: 5.55, urgency: .98, waitMs: 1180, focus: "bowling", label: "Pace attack" },
  PBKS_POWER_BATTING: { bidMultiplier: 6.2, urgency: 1.12, waitMs: 760, focus: "batting", label: "Power batting" },
  RR_BUDGET: { bidMultiplier: 4.3, urgency: .82, waitMs: 1450, label: "Budget-first" },
  SRH_BOWLING_DEPTH: { bidMultiplier: 5.9, urgency: 1.1, waitMs: 820, focus: "bowling", label: "Bowling depth" },
  GT_BALANCED_VALUE: { bidMultiplier: 5.45, urgency: .96, waitMs: 1240, label: "Balanced value" },
  LSG_OVERSEAS_SCOUT: { bidMultiplier: 5.85, urgency: 1.04, waitMs: 940, focus: "batting", label: "Batting depth" }
});

const TEAM_STRATEGIES = Object.freeze({
  CSK: "CSK_BALANCED", MI: "MI_AGGRESSIVE", RCB: "RCB_BATTER_FOCUS", KKR: "KKR_SPIN_FOCUS", DC: "DC_PACE_FOCUS",
  PBKS: "PBKS_POWER_BATTING", RR: "RR_BUDGET", SRH: "SRH_BOWLING_DEPTH", GT: "GT_BALANCED_VALUE", LSG: "LSG_OVERSEAS_SCOUT"
});
const MIN_SQUAD_SIZE = 18;
const MAX_OVERSEAS = 8;
const BASE_SLOT_RESERVE = 2_000_000;

function category(player = {}) {
  const role = `${player.role || ""} ${player.specialism || ""} ${player.type || ""}`.toLowerCase();
  const bowling = `${player.bowlingStyle || ""} ${role}`.toLowerCase();
  if (/wicket.?keeper|\bkeeper\b|wk\b/.test(role)) return "wicketkeeper";
  if (/all.?round/.test(role)) return "allrounder";
  if (/spin|spinner|off.?break|leg.?break/.test(bowling)) return "spin";
  if (/bowler|fast|pace|seam/.test(bowling)) return "pace";
  if (/batter|batsman|batting/.test(role)) return "batting";
  return "other";
}

function squadCounts(squad = []) {
  const counts = { batting: 0, wicketkeeper: 0, allrounder: 0, spin: 0, pace: 0, other: 0, overseas: 0 };
  for (const player of squad) {
    counts[category(player)]++;
    if (nationality(player) === true) counts.overseas++;
  }
  return counts;
}

function playerQuality(player = {}, deficits = {}, focus = "") {
  const role = category(player);
  const stats = { ...(player.stats || {}), ...(player.careerStats || {}) };
  const matches = Number(stats.iplMatches ?? stats.matches ?? player.ipl2025Matches ?? 0);
  const runs = Number(stats.runs ?? 0);
  const wickets = Number(stats.wickets ?? 0);
  const strikeRate = Number(stats.strikeRate ?? stats.battingStrikeRate ?? 0);
  const average = Number(stats.average ?? stats.battingAverage ?? 0);
  const capped = String(player.cappedStatus || player.classification || "").toLowerCase() === "capped";
  const evidenceScore = Math.min(3.5, matches / 80 + runs / 5000 + wickets / 120 + strikeRate / 240 + average / 120);
  const needBoost = Math.min(1.35, 1 + Math.max(0, Number(deficits[role] || 0)) * 0.12);
  const focusBoost = focus && ((focus === "batting" && ["batting", "wicketkeeper"].includes(role)) || (focus === "bowling" && ["spin", "pace", "allrounder"].includes(role))) ? 1.12 : 1;
  return { role, multiplier: Math.min(1.55, 1 + (capped ? 0.15 : 0) + evidenceScore * 0.15), needBoost, focusBoost };
}

function decideBid({ team, player, currentBid = 0, leadingTeam = "None", minimumBid, profileName, edition }) {
  const profile = PROFILES[profileName] || PROFILES.CSK_BALANCED;
  const squad = Array.isArray(team?.squad) ? team.squad : [];
  if (squad.some(member => nationality(member) === null)) {
    return { shouldBid: false, reason: "SQUAD_NATIONALITY_UNVERIFIED", maximumBid: 0 };
  }
  const purse = Math.max(0, Number(team?.purse) || 0);
  const maxSize = Math.min(25, Number(team?.maxSquadSize) || 25);
  const slots = Math.max(0, maxSize - squad.length);
  const overseasCount = Number(team?.overseasCount ?? squadCounts(squad).overseas);
  const overseas = nationality(player);
  if (overseas === null) return { shouldBid: false, reason: "PLAYER_NATIONALITY_UNVERIFIED", maximumBid: 0 };
  const playerIsIndian = !overseas;
  if (leadingTeam === team?.teamName || slots <= 0 || purse <= 0 || (!playerIsIndian && overseasCount >= MAX_OVERSEAS)) {
    return { shouldBid: false, reason: "ROSTER_OR_LEADER_LIMIT", maximumBid: 0 };
  }

  const counts = squadCounts(squad);
  const deficits = {
    batting: Math.max(0, 4 - counts.batting),
    wicketkeeper: Math.max(0, 1 - counts.wicketkeeper),
    allrounder: Math.max(0, 2 - counts.allrounder),
    spin: Math.max(0, 2 - counts.spin),
    pace: Math.max(0, 3 - counts.pace)
  };
  const quality = playerQuality(player, deficits, profile.focus);
  const openingRupees = Math.max(0, Number(player?.basePrice) || 0) * 100_000;
  const openingCr = openingRupees / 10_000_000;
  const squadNeed = squad.length < MIN_SQUAD_SIZE ? 1.15 : Math.max(0.45, 1 - Math.max(0, squad.length - MIN_SQUAD_SIZE) * 0.08);
  const scarcity = quality.needBoost * (counts.wicketkeeper === 0 && quality.role === "wicketkeeper" ? 1.3 : 1);
  const valueMultiplier = profile.bidMultiplier * profile.urgency * quality.multiplier * scarcity * quality.focusBoost * squadNeed / Math.max(1, 1 + (openingCr - 0.2) * 0.12);
  const sensibleValue = openingRupees * valueMultiplier;
  const requiredSlots = Math.max(0, Math.min(slots, MIN_SQUAD_SIZE - squad.length));
  const reserve = requiredSlots * BASE_SLOT_RESERVE;
  const affordableMaximum = Math.max(0, purse - reserve);
  const maximumBid = Math.min(affordableMaximum, sensibleValue);
  const next = Number(minimumBid ?? nextBidAmount(currentBid, player?.basePrice));
  if (!Number.isSafeInteger(next) || next > maximumBid || next > purse) {
    return { shouldBid: false, reason: "ABOVE_SENSIBLE_MAXIMUM", maximumBid: Math.floor(maximumBid), profile: profileName, edition };
  }

  const premium = quality.multiplier >= 1.55 || (openingCr >= 1 && quality.multiplier >= 1.35);
  return {
    shouldBid: true,
    bid: next,
    maximumBid: Math.floor(maximumBid),
    targetPriority: scarcity >= 1.2 ? "PRIORITY" : scarcity >= 1.05 ? "SECONDARY" : "LOW",
    reason: premium ? "PREMIUM_TARGET" : "SQUAD_FIT",
    profile: profileName,
    role: quality.role,
    remainingSlots: slots,
    purseAfterBid: purse - next,
    targetScore: Number((quality.multiplier * quality.needBoost * quality.focusBoost).toFixed(3)),
    edition
  };
}

function assessFranchise({ team, poolCount, edition, strategy }) {
  const squad = Array.isArray(team?.squad) ? team.squad : [];
  const counts = squadCounts(squad);
  return {
    teamName: team?.teamName || "",
    edition: edition || "",
    strategy: strategy || "BALANCED",
    squadSize: squad.length,
    remainingSlots: Math.max(0, (Number(team?.maxSquadSize) || 25) - squad.length),
    purse: Number(team?.purse) || 0,
    retainedSpend: Number(team?.retentionCost) || 0,
    availablePoolCount: Number(poolCount) || 0,
    counts,
    weaknesses: Object.entries({ batting: 4, wicketkeeper: 1, allrounder: 2, spin: 2, pace: 3 })
      .filter(([role, target]) => counts[role] < target).map(([role]) => role)
  };
}

module.exports = { PROFILES, TEAM_STRATEGIES, category, squadCounts, playerQuality, decideBid, assessFranchise };
