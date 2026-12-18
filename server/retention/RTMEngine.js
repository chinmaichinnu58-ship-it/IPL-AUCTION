const path = require("path");
const mongoose = require("mongoose");
const { assertResolutionFence } = require("../services/roomResolutionLease");
const Team = require("../models/Team");
const AuctionRoom = require("../models/AuctionRoom");
const SoldPlayer = require("../models/SoldPlayer");
const AuctionState = require("../models/AuctionState");
const { isValidCounterBid } = require("../services/bidRules");
const completeSquads = require("./ipl2024/completeSquads.json");
const retainedPlayers = require("../retainedPlayers.json");
const { officialProfile } = require("../services/playerProfile");
const { nationality } = require("../services/squadIdentity");
const { auctionRecordFilter, catalogIdFor } = require("../services/auctionPlayerIdentity");
const { parseDateOfBirth } = require("../services/dateOfBirth");

// -----------------------------------------------------------------------------
// 1. NAME NORMALIZATION & 2024 SQUAD LOOKUP
// -----------------------------------------------------------------------------
function normalizePlayerName(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// Build a name-to-candidates map rather than a single-value map. The 2025
// auction catalog contains duplicate display names, so role/date-of-birth must
// disambiguate a 2024 franchise link before RTM is offered.
const player2024Map = new Map();
if (completeSquads && completeSquads.teams) {
  Object.entries(completeSquads.teams).forEach(([teamCode, players]) => {
    (players || []).forEach(player => {
      if (!player || !player.name) return;
      const key = normalizePlayerName(player.name);
      const candidates = player2024Map.get(key) || [];
      candidates.push({
        previousFranchise: teamCode,
        name: player.name,
        role: player.role,
        country: player.country,
        cappedStatus: player.cappedStatus,
        basePrice: player.basePrice,
        dateOfBirth: player.dateOfBirth || null
      });
      player2024Map.set(key, candidates);
    });
  });
}

// Common name aliases/variations across IPL datasets
const NAME_ALIASES = {
  "syed khaleel ahmed": "khaleel ahmed",
  "avanish aravelly": "avanish rao aravelly",
  "abhishek porel": "abishek porel",
  "rilee rossouw": "rr rossouw",
  "arnshin kulkarni": "arshin kulkarni",
  "lalit yadav": "lalit yadav looks on"
};

function normalizeRole(value) {
  const role = String(value || "").toUpperCase().replace(/[^A-Z]/g, "");
  if (["BATTER", "BATSMAN"].includes(role)) return "BATTER";
  if (["WICKETKEEPER", "KEEPER", "WK"].includes(role)) return "WICKETKEEPER";
  if (role === "ALLROUNDER") return "ALLROUNDER";
  if (role === "BOWLER") return "BOWLER";
  return role;
}

function dateKey(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function getPreviousFranchise(playerOrName) {
  const player = playerOrName && typeof playerOrName === "object" ? playerOrName : {};
  const rawName = typeof playerOrName === "string"
    ? playerOrName
    : (player.name || player.playerName);
  if (!rawName) return null;
  const norm = normalizePlayerName(rawName);
  const alias = NAME_ALIASES[norm];
  let candidates = player2024Map.get(norm) || (alias ? player2024Map.get(alias) : null);

  // Token subset matching is used only when it produces an unambiguous set.
  if (!candidates) {
    const tokens = norm.split(" ");
    const matches = [];
    for (const [key, values] of player2024Map.entries()) {
      const keyTokens = key.split(" ");
      if (tokens[tokens.length - 1] === keyTokens[keyTokens.length - 1]) {
        const matchCount = tokens.filter(token => keyTokens.includes(token)).length;
        if (matchCount >= 2 || (tokens.length === 2 && matchCount === 2)) {
          matches.push(...values);
        }
      }
    }
    candidates = matches.length ? matches : null;
  }

  if (!candidates?.length) return null;
  let matches = [...candidates];

  const currentRole = normalizeRole(player.role || player.primaryRole);
  if (currentRole) {
    const roleMatches = matches.filter(candidate => normalizeRole(candidate.role) === currentRole);
    if (roleMatches.length) matches = roleMatches;
    else if (matches.some(candidate => normalizeRole(candidate.role))) return null;
  }

  const currentDob = dateKey(player.dateOfBirth);
  if (currentDob) {
    const knownDobMatches = matches.filter(candidate => dateKey(candidate.dateOfBirth));
    if (knownDobMatches.length) {
      const dobMatches = knownDobMatches.filter(candidate => dateKey(candidate.dateOfBirth) === currentDob);
      if (!dobMatches.length) return null;
      matches = dobMatches;
    }
  }

  return matches.length === 1 ? matches[0] : null;
}

// -----------------------------------------------------------------------------
// 2. RTM ELIGIBILITY VALIDATION
// -----------------------------------------------------------------------------
async function checkRTMEligibility(roomId, player, leadingTeam, currentBid) {
  try {
    if (!roomId || !player || !leadingTeam || leadingTeam === "None" || !currentBid || currentBid <= 0) {
      return { eligible: false, reason: "INVALID_PARAMETERS" };
    }

    const cleanRoomId = String(roomId).trim().toUpperCase();
    const bidAmount = Number(currentBid);

    const room = await AuctionRoom.findOne({
      roomCode: { $regex: new RegExp(`^${cleanRoomId}$`, "i") }
    }).lean();
    if (!room) {
      return { eligible: false, reason: "ROOM_NOT_FOUND" };
    }

    // RTM is exclusively for Mega Auctions with retentions finalized
    const isMega = String(room.auctionType || "mega").toLowerCase() === "mega";
    const isFinalized = Boolean(
      room.retentionFinalized === true ||
      room.retentionStatus === "FINALIZED" ||
      room.retentionMode === "OFFICIAL_2025" ||
      !room.retentionMode ||
      room.auctionStarted === true
    );

    if (!isMega || !isFinalized) {
      return { eligible: false, reason: "NOT_MEGA_OR_UNFINALIZED" };
    }

    // 1. Identify player's previous franchise
    const previous = getPreviousFranchise(player);
    const prevTeamName = previous?.previousFranchise || player.previousFranchise;
    if (!prevTeamName) {
      return { eligible: false, reason: "NO_PREVIOUS_FRANCHISE" };
    }

    // 2. Previous franchise cannot RTM their own leading bid
    if (String(prevTeamName).toUpperCase() === String(leadingTeam).toUpperCase()) {
      return { eligible: false, reason: "LEADING_TEAM_IS_PREVIOUS_FRANCHISE" };
    }

    // 3. Find the previous team document in this room
    const team = await Team.findOne({
      roomId: { $regex: new RegExp(`^${cleanRoomId}$`, "i") },
      teamName: { $regex: new RegExp(`^${prevTeamName}$`, "i") }
    });
    if (!team) {
      return { eligible: false, reason: "PREVIOUS_TEAM_NOT_IN_ROOM" };
    }

    // 4. Must have at least 1 RTM card available
    const rtmCards = Number(team.rtmCardsRemaining || 0);
    if (rtmCards <= 0) {
      return { eligible: false, reason: "NO_RTM_CARDS_REMAINING", previousFranchise: prevTeamName };
    }

    // 5. Must have sufficient purse to match
    if (Number(team.purse || 0) < bidAmount) {
      return { eligible: false, reason: "INSUFFICIENT_PURSE", previousFranchise: prevTeamName, purse: team.purse, required: bidAmount };
    }

    // 6. Squad limit (max 25)
    const currentSquadSize = (team.squad || []).length;
    if (currentSquadSize >= 25) {
      return { eligible: false, reason: "SQUAD_FULL", previousFranchise: prevTeamName };
    }

    // 7. Overseas limit (max 8)
    const overseas = nationality({ country: player.country || previous.country, isOverseas: player.isOverseas });
    if (overseas === null) return { eligible: false, reason: "PLAYER_NATIONALITY_UNVERIFIED", previousFranchise: prevTeamName };
    const isIndian = !overseas;
    if (!isIndian && (team.overseasCount || 0) >= 8) {
      return { eligible: false, reason: "OVERSEAS_LIMIT_REACHED", previousFranchise: prevTeamName };
    }

    // 8. Capped / Uncapped Composition Limits (Max 5 Capped, Max 2 Uncapped Indian total)
    const cappedStatus = String(player.cappedStatus || previous.cappedStatus || "Capped").trim();
    const isCapped = cappedStatus.toLowerCase() === "capped";

    // Count capped & uncapped retentions + previous RTMs
    let cappedCount = 0;
    let uncappedCount = 0;

    // Direct retentions
    (team.retentionSelection || []).forEach(rp => {
      if (String(rp.cappedStatus || "").toLowerCase() === "uncapped") {
        uncappedCount++;
      } else {
        cappedCount++;
      }
    });

    // Previous RTM acquisitions in this auction
    (team.squad || []).forEach(sp => {
      if (sp.acquiredVia === "RTM") {
        if (String(sp.cappedStatus || "").toLowerCase() === "uncapped") {
          uncappedCount++;
        } else {
          cappedCount++;
        }
      }
    });

    if (isCapped && cappedCount >= 5) {
      return { eligible: false, reason: "MAX_CAPPED_REACHED", previousFranchise: prevTeamName };
    }

    if (!isCapped && isIndian && uncappedCount >= 2) {
      return { eligible: false, reason: "MAX_UNCAPPED_REACHED", previousFranchise: prevTeamName };
    }

    // 9. Check if player was already retained by this team
    const alreadyRetained = (team.retainedPlayers || []).some(
      rpName => normalizePlayerName(rpName) === normalizePlayerName(player.name)
    );
    if (alreadyRetained) {
      return { eligible: false, reason: "ALREADY_RETAINED", previousFranchise: prevTeamName };
    }

    // All conditions verified and satisfied!
    return {
      eligible: true,
      rtmTeam: prevTeamName,
      previousFranchise: prevTeamName,
      rtmCardsRemaining: rtmCards,
      purse: team.purse,
      isCapped,
      isIndian
    };

  } catch (error) {
    console.error("CHECK RTM ELIGIBILITY ERROR:", error);
    // Infrastructure/data-access errors are not the same as a genuine
    // ineligibility decision. Callers must not sell the player while the
    // previous-franchise entitlement could not be verified.
    return { eligible: false, retryable: true, reason: error.message || "RTM eligibility could not be verified." };
  }
}

// -----------------------------------------------------------------------------
// 3. EXECUTE RTM DECISION (ATOMIC TRANSACTION / STATE UPDATE)
// -----------------------------------------------------------------------------
async function executeRTMMatch(roomId, player, rtmTeamName, highestBidder, amount) {
  const cleanRoomId = String(roomId).trim().toUpperCase();
  const bidValue = Number(amount);
  if (!Number.isSafeInteger(bidValue) || bidValue <= 0) throw new Error("RTM sale price is invalid.");
  const profile = officialProfile(player, player.edition || "2025-mega") || player;
  const overseas = nationality(profile);
  if (overseas === null) throw new Error("Player nationality must be verified before RTM settlement.");
  const isIndian = !overseas;
  const session = await mongoose.startSession();
  let rtmCardsRemaining = 0;
  let remainingPurse = 0;
  try {
    await session.withTransaction(async () => {
      await assertResolutionFence(session);
      const existingSale = await SoldPlayer.findOne(auctionRecordFilter({ roomId: cleanRoomId, player, nameField: "playerName" })).session(session);
      if (existingSale) throw new Error("This player has already been sold in this room.");
      const rtmTeam = await Team.findOne({ roomId: cleanRoomId, teamName: rtmTeamName }).session(session);
      if (!rtmTeam) throw new Error(`RTM Team ${rtmTeamName} not found.`);
      if (rtmTeam.exitStatus && rtmTeam.exitStatus !== "ACTIVE") throw new Error(`${rtmTeamName} is frozen and cannot exercise RTM.`);
      if (Number(rtmTeam.purse) < bidValue) throw new Error(`Insufficient purse balance for ${rtmTeamName}.`);
      if (Number(rtmTeam.rtmCardsRemaining || 0) <= 0) throw new Error(`${rtmTeamName} has no remaining RTM cards.`);
      if ((rtmTeam.squad || []).length >= Number(rtmTeam.maxSquadSize || 25)) throw new Error(`${rtmTeamName} has a full squad.`);
      if (!isIndian && Number(rtmTeam.overseasCount || 0) >= 8) throw new Error(`${rtmTeamName} has reached the overseas player limit.`);

      await SoldPlayer.create([{
        roomId: cleanRoomId,
        playerName: player.name,
        ...(player.edition ? { edition: player.edition } : {}),
        ...(catalogIdFor(player) != null ? { catalogId: catalogIdFor(player) } : {}),
        teamName: rtmTeamName,
        soldPrice: bidValue,
        isRtm: true,
        matchedFromTeam: highestBidder
      }], { session });
      rtmTeam.purse -= bidValue;
      rtmTeam.rtmCardsRemaining = Math.max(0, Number(rtmTeam.rtmCardsRemaining || 0) - 1);
      rtmTeam.squad.push({
        playerId: String(player._id || player.id || ""),
        playerName: player.name,
        photoUrl: player.photoUrl || player.imageUrl || "",
        role: profile.role || player.role,
        primaryRole: profile.primaryRole || profile.role || player.role,
        secondaryRole: profile.secondaryRole || null,
        country: profile.country || player.country,
        countryCode: profile.countryCode || null,
        isOverseas: overseas,
        isWicketkeeper: profile.isWicketkeeper ?? false,
        battingStyle: profile.battingStyle || player.battingStyle,
        bowlingStyle: profile.bowlingStyle || player.bowlingStyle,
        classificationSource: profile.classificationSource || null,
        dateOfBirth: parseDateOfBirth(player.dateOfBirth, {
          sourceFormat: player.edition === "2026-mini" ? "DMY" : "auto"
        }),
        age: player.age,
        cappedStatus: player.cappedStatus || player.classification,
        testCaps: player.testCaps,
        odiCaps: player.odiCaps,
        t20Caps: player.t20Caps,
        ipl2025Matches: player.ipl2025Matches,
        price: bidValue,
        acquiredVia: "RTM",
        cappedStatus: player.cappedStatus
      });
      if (isIndian) rtmTeam.indianCount = (rtmTeam.indianCount || 0) + 1;
      else rtmTeam.overseasCount = (rtmTeam.overseasCount || 0) + 1;
      await rtmTeam.save({ session });
      rtmCardsRemaining = rtmTeam.rtmCardsRemaining;
      remainingPurse = rtmTeam.purse;
    });
  } finally {
    await session.endSession();
  }

  return {
    success: true,
    winningTeam: rtmTeamName,
    amount: bidValue,
    finalAmount: bidValue,
    isRtm: true,
    rtmCardsRemaining,
    purse: remainingPurse
  };
}

async function executeRTMDecline(roomId, player, arg3, arg4, arg5, consumeRtmCard = false) {
  const cleanRoomId = String(roomId).trim().toUpperCase();
  let rtmTeamName = null;
  let highestBidder = arg3;
  let amount = arg4;
  if (arg5 !== undefined) {
    // Gracefully handle (roomId, player, rtmTeam, highestBidder, amount)
    rtmTeamName = arg3;
    highestBidder = arg4;
    amount = arg5;
  }
  const bidValue = Number(amount);
  if (!Number.isSafeInteger(bidValue) || bidValue <= 0) throw new Error("Final sale price is invalid.");
  const profile = officialProfile(player, player.edition || "2025-mega") || player;
  const overseas = nationality(profile);
  if (overseas === null) throw new Error("Player nationality must be verified before RTM settlement.");
  const isIndian = !overseas;
  const session = await mongoose.startSession();
  let remainingPurse = 0;
  let rtmCardsRemaining;
  try {
    await session.withTransaction(async () => {
      await assertResolutionFence(session);
      const existingSale = await SoldPlayer.findOne(auctionRecordFilter({ roomId: cleanRoomId, player, nameField: "playerName" })).session(session);
      if (existingSale) throw new Error("This player has already been sold in this room.");
      const winnerTeam = await Team.findOne({ roomId: cleanRoomId, teamName: highestBidder }).session(session);
      if (!winnerTeam) throw new Error(`Highest bidding team ${highestBidder} not found.`);
      if (winnerTeam.exitStatus && winnerTeam.exitStatus !== "ACTIVE") throw new Error(`${highestBidder} is frozen and cannot complete the sale.`);
      if (Number(winnerTeam.purse) < bidValue) throw new Error(`Insufficient purse balance for ${highestBidder}.`);
      if ((winnerTeam.squad || []).length >= Number(winnerTeam.maxSquadSize || 25)) throw new Error(`${highestBidder} has a full squad.`);
      if (!isIndian && Number(winnerTeam.overseasCount || 0) >= 8) throw new Error(`${highestBidder} has reached the overseas player limit.`);
      const rtmTeam = consumeRtmCard && rtmTeamName
        ? await Team.findOne({ roomId: cleanRoomId, teamName: rtmTeamName }).session(session)
        : null;
      if (consumeRtmCard && (!rtmTeam || Number(rtmTeam.rtmCardsRemaining || 0) <= 0)) {
        throw new Error(`No RTM card is available for ${rtmTeamName || 'the previous franchise'}.`);
      }

      await SoldPlayer.create([{
        roomId: cleanRoomId,
        playerName: player.name,
        ...(player.edition ? { edition: player.edition } : {}),
        ...(catalogIdFor(player) != null ? { catalogId: catalogIdFor(player) } : {}),
        teamName: highestBidder,
        soldPrice: bidValue,
        isRtm: false
      }], { session });
      winnerTeam.purse -= bidValue;
      winnerTeam.squad.push({
        playerId: String(player._id || player.id || ""),
        playerName: player.name,
        photoUrl: player.photoUrl || player.imageUrl || "",
        role: profile.role || player.role,
        primaryRole: profile.primaryRole || profile.role || player.role,
        secondaryRole: profile.secondaryRole || null,
        country: profile.country || player.country,
        countryCode: profile.countryCode || null,
        isOverseas: overseas,
        isWicketkeeper: profile.isWicketkeeper ?? false,
        battingStyle: profile.battingStyle || player.battingStyle,
        bowlingStyle: profile.bowlingStyle || player.bowlingStyle,
        classificationSource: profile.classificationSource || null,
        price: bidValue,
        acquiredVia: "BID",
        cappedStatus: player.cappedStatus
      });
      if (isIndian) winnerTeam.indianCount = (winnerTeam.indianCount || 0) + 1;
      else winnerTeam.overseasCount = (winnerTeam.overseasCount || 0) + 1;
      await winnerTeam.save({ session });
      remainingPurse = winnerTeam.purse;
      if (rtmTeam) {
        rtmTeam.rtmCardsRemaining = Math.max(0, Number(rtmTeam.rtmCardsRemaining || 0) - 1);
        await rtmTeam.save({ session });
        rtmCardsRemaining = rtmTeam.rtmCardsRemaining;
      }
    });
  } finally {
    await session.endSession();
  }

  return {
    success: true,
    winningTeam: highestBidder,
    amount: bidValue,
    finalAmount: bidValue,
    isRtm: false,
    rtmCardsRemaining,
    purse: remainingPurse
  };
}

// -----------------------------------------------------------------------------
// 4. VALIDATE RTM COUNTER-BID
// -----------------------------------------------------------------------------
async function validateCounterBid(roomId, teamName, currentBid, counterBidAmount) {
  try {
    const cleanRoomId = String(roomId).trim().toUpperCase();
    const current = Number(currentBid);
    const counter = Number(counterBidAmount);

    if (!Number.isFinite(counter) || counter <= 0) {
      return { valid: false, reason: "INVALID_AMOUNT", message: "Please enter a valid counter-bid amount." };
    }

    if (!isValidCounterBid(counter, current)) {
      return {
        valid: false,
        reason: "BID_TOO_LOW",
        message: `Counter-bid must meet the next valid increase from ₹${(current / 10000000).toFixed(2)} Cr.`
      };
    }

    const team = await Team.findOne({
      roomId: { $regex: new RegExp(`^${cleanRoomId}$`, "i") },
      teamName: { $regex: new RegExp(`^${teamName}$`, "i") }
    });

    if (!team) {
      return { valid: false, reason: "TEAM_NOT_FOUND", message: `Team ${teamName} not found in this room.` };
    }

    if (Number(team.purse || 0) < counter) {
      return {
        valid: false,
        reason: "INSUFFICIENT_PURSE",
        message: `${teamName} has only ₹${(Number(team.purse) / 10000000).toFixed(2)} Cr purse remaining, which cannot cover ₹${(counter / 10000000).toFixed(2)} Cr.`
      };
    }

    return {
      valid: true,
      counterBid: counter,
      purse: team.purse
    };
  } catch (error) {
    return { valid: false, reason: "ERROR", message: error.message };
  }
}

module.exports = {
  normalizePlayerName,
  getPreviousFranchise,
  checkRTMEligibility,
  executeRTMMatch,
  executeRTMDecline,
  validateCounterBid
};
