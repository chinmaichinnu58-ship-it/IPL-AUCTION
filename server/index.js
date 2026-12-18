const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const mongoose = require("mongoose");
const { performance, monitorEventLoopDelay } = require("node:perf_hooks");

const auctionRoutes = require("./routes/auction.routes");
const lobbyRoutes = require("./routes/lobby.routes");
const dataRoutes = require("./routes/data.routes");
const teamRoutes = require("./routes/team.routes");
const playerRoutes = require("./routes/player.routes");
const reportRoutes = require("./routes/report.routes");
const tradeRoutes = require("./routes/trade.routes");
const franchiseExitRoutes = require("./routes/franchiseExit.routes");
const franchiseExitController = require("./controllers/franchiseExit.controller");
const auctionController = require("./controllers/auction.controller");
const { settleExpiredAuction } = require("./services/expiredAuctionSettlement");
const { startAuctionSnapshotPublisher } = require("./services/auctionSnapshot");
const { configureSocketDistribution } = require("./services/socketDistribution");
const {
  withRoomResolutionLease, fencedResolutionWrite, stopAcceptingResolutions, drainResolutions
} = require("./services/roomResolutionLease");
const { databaseReady, logEvent, requestLog } = require("./services/backendLifecycle");
const {
  roomStates,
  getActivePlayer,
  advancePlayer,
  loadPlayers,
  formatActivePlayer
} = require("./controllers/auction.controller"); 
const {
  checkRTMEligibility,
  executeRTMMatch,
  executeRTMDecline,
  getPreviousFranchise
} = require("./retention/RTMEngine");
const AuctionState = require("./models/AuctionState");
const { captureBidState, acceptBidWithHistory, clearCompletedBidOperation } = require("./services/bidAcceptance");
const { nationality } = require("./services/squadIdentity");
const { extendThinkTime } = require("./services/thinkTime");
const AIBotManager = require("./models/AIBotManager");
const Team = require("./models/Team");
const { TEAM_STRATEGIES, PROFILES, decideBid, assessFranchise } = require("./services/aiAuctionManager");
const AuctionRoom = require("./models/AuctionRoom");
const SoldPlayer = require("./models/SoldPlayer");
const Bid = require("./models/Bid");
const UnsoldPlayer = require("./models/UnsoldPlayer");
const { isValidRoomSession } = require("./services/sessionAuth");
const { secondsRemaining, canActivateRtm, normalizeTimerLimit, configureNextTimer } = require("./services/auctionTimer");
const { shouldConsumeRtmCard } = require("./services/rtmRules");
const { nextBidAmount, isValidBidAmount } = require("./services/bidRules");
const { auctionRecordFilter, catalogIdFor } = require("./services/auctionPlayerIdentity");
const { RoomConnectionTracker } = require("./services/roomConnectionTracker");
const { officialProfile } = require("./services/playerProfile");
const { parseDateOfBirth } = require("./services/dateOfBirth");
const { QUESTION_SECONDS: PRESS_QUESTION_SECONDS, normalizeSet, createSession: createPressConferenceSession, publicSnapshot: pressConferenceSnapshot } = require("./services/pressConference");

const devPerfEnabled = process.env.NODE_ENV !== "production" && (
  process.env.NODE_ENV === "development" ||
  process.env.npm_lifecycle_event === "dev:server" ||
  process.env.npm_lifecycle_event === "dev" ||
  process.env.PERF_LOGS === "1"
);
let bidPerfSequence = 0;
const mongoCommandSamples = new Map();

if (devPerfEnabled) {
  const eventLoopDelay = monitorEventLoopDelay({ resolution: 20 });
  eventLoopDelay.enable();
  const eventLoopReport = setInterval(() => {
    const mongoCommands = Array.from(mongoCommandSamples.values()).map(sample => {
      const sorted = [...sample.durations].sort((a, b) => a - b);
      return {
        database: sample.database,
        command: sample.command,
        count: sorted.length,
        averageMs: Number((sorted.reduce((sum, value) => sum + value, 0) / Math.max(1, sorted.length)).toFixed(2)),
        p95Ms: sorted.length ? Number(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)].toFixed(2)) : null,
        maxMs: sorted.length ? Number(sorted[sorted.length - 1].toFixed(2)) : null
      };
    });
    console.info("[PERF][event-loop]", {
      p50Ms: Number((eventLoopDelay.percentile(50) / 1e6).toFixed(2)),
      p95Ms: Number((eventLoopDelay.percentile(95) / 1e6).toFixed(2)),
      p99Ms: Number((eventLoopDelay.percentile(99) / 1e6).toFixed(2)),
      maxMs: Number((eventLoopDelay.max / 1e6).toFixed(2)),
      mongoCommands
    });
    mongoCommandSamples.clear();
    eventLoopDelay.reset();
  }, 15000);
  eventLoopReport.unref();
}

const app = express();
let shuttingDown = false;
let stopSnapshotPublisher = () => {};
let stopRecoverySweep = () => {};
const analysisRoutes = require('./routes/analysis.routes');
const ratingRoutes = require('./routes/rating.routes');


const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
  .split(",").map(value => value.trim()).filter(Boolean);
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json());
if (process.env.REQUEST_LOGS === "true") app.use(requestLog);
app.use((req, res, next) => {
  if (shuttingDown && !["/health", "/ready"].includes(req.path)) {
    return res.status(503).json({ status: "draining" });
  }
  next();
});

const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: allowedOrigins, credentials: true }
});

app.set("io", io);

const roomConnections = new RoomConnectionTracker();
function publishRoomConnections(roomId) {
  const snapshot = roomConnections.snapshot(roomId);
  const room = roomStates[roomId];
  if (room) {
    room.connectedManagers = snapshot.connectedList;
    room.hostOnline = snapshot.hostOnline;
  }
  io.to(roomId).emit("activeManagersUpdate", snapshot);
}
app.set("canActAsAuctionFallback", (roomId, teamName) => {
  const room = roomStates[String(roomId || "").trim().toUpperCase()];
  return Boolean(
    room &&
    !room.hostOnline &&
    Array.isArray(room.connectedManagers) &&
    room.connectedManagers[0] === String(teamName || "").trim().toUpperCase()
  );
});

const { remainingRTMSeconds, legacyRTMDeadline } = require("./services/rtmDeadline");
const activeIntervals = {};
const activeRtmIntervals = {};
const transitionedPlayers = {};
const expiryResolutionLocks = new Set();
const aiDecisionTimers = new Map();
const pressConferenceIntervals = new Map();
const pressConferenceStartTimers = new Map();
const pressConferenceFinishTimers = new Map();
const pressConferenceAdvanceLocks = new Set();
const roundStartTimers = new Map();
let acceptBidRequestThroughEngine = null;

const AUCTION_TIMER_SECONDS = 6;
// RTM uses a server-authoritative 12-second clock for every decision phase.
const RTM_TIMER_SECONDS = 12;

function stopServerTimer(roomId) {
  if (activeIntervals[roomId]) {
    clearInterval(activeIntervals[roomId]);
    delete activeIntervals[roomId];
  }
}

function stopRTMTimer(roomId, expectedSessionId = null) {
  const entry = activeRtmIntervals[roomId];
  if (!entry || (expectedSessionId && entry.sessionId !== expectedSessionId)) return false;
  clearInterval(entry.timer);
  delete activeRtmIntervals[roomId];
  return true;
}

function cancelAIBotDecisions(roomId) {
  const prefix = `${roomId}:`;
  for (const [key, timer] of aiDecisionTimers.entries()) {
    if (!key.startsWith(prefix)) continue;
    clearTimeout(timer);
    aiDecisionTimers.delete(key);
  }
}

async function validateCounterBid(roomId, teamName, currentBid, counterBidAmount) {
  const bid = Number(counterBidAmount);
  const current = Number(currentBid);

  if (!Number.isFinite(bid) || bid <= 0) {
    return { valid: false, message: "Enter a valid counter-bid amount." };
  }
  if (!Number.isFinite(current) || bid <= current) {
    return {
      valid: false,
      message: `Counter-bid must be higher than ₹${(current / 10000000).toFixed(2)} Cr.`
    };
  }

  const Team = require("./models/Team");
  const team = await Team.findOne({
    roomId,
    teamName: String(teamName || "").trim().toUpperCase()
  }).lean();

  if (!team) {
    return { valid: false, message: "Could not find the highest-bidding team in this room." };
  }

  const purse = Number(team.purse);
  if (!Number.isFinite(purse) || bid > purse) {
    return { valid: false, message: "Counter-bid exceeds the team's remaining purse." };
  }

  return { valid: true };
}

const expiryRetryTimers = new Map();
function scheduleExpiryRecovery(roomId, playerId, attempt = 1) {
  if (shuttingDown || attempt > 5 || expiryRetryTimers.has(roomId)) return;
  const timer = setTimeout(async () => {
    expiryRetryTimers.delete(roomId);
    const room = roomStates[roomId];
    if (!room) return;
    const player = getActivePlayer(room);
    try {
      const state = await AuctionState.findOne({ roomId }).select("timerStatus activePlayerId").lean();
      if (String(state?.activePlayerId || "") !== playerId) return;
      if (state.timerStatus === "RESOLVING") await recoverAuctionResolution(roomId);
      else if (["EXPIRING", "ACTIVE"].includes(state.timerStatus) && String(player?._id || player?.id || "") === playerId) await handleAuctionTimerExpiry(roomId, attempt + 1);
    } catch (error) {
      console.error(`[Auction] Recovery retry failed for ${roomId}:`, error.message);
      scheduleExpiryRecovery(roomId, playerId, attempt + 1);
    }
  }, Math.min(1000 * attempt, 5000));
  timer.unref?.();
  expiryRetryTimers.set(roomId, timer);
}

async function handleAuctionTimerExpiry(roomId, attempt = 1) {
  try {
    const result = await withRoomResolutionLease(roomId, () => handleLeasedAuctionTimerExpiry(roomId, attempt));
    if (result === null) {
      const room = roomStates[roomId];
      const player = room && getActivePlayer(room);
      const id = String(player?._id || player?.id || "");
      if (id) scheduleExpiryRecovery(roomId, id, attempt);
    }
    return result;
  }
  catch (error) {
    const room = roomStates[roomId];
    const player = room && getActivePlayer(room);
    const id = String(player?._id || player?.id || "");
    if (id) scheduleExpiryRecovery(roomId, id, attempt);
    console.error("[Auction] Could not acquire resolution lease:", error.message);
  }
}

async function handleLeasedAuctionTimerExpiry(roomId, attempt = 1) {
  const room = roomStates[roomId];
  if (!room) return;
  const activePlayer = getActivePlayer(room);
  const activePlayerId = String(activePlayer?._id || activePlayer?.id || "");
  if (!room || !activePlayerId) return;
  const lockKey = `${roomId}:${activePlayerId}`;
  if (expiryResolutionLocks.has(lockKey)) return;
  expiryResolutionLocks.add(lockKey);
  try {
    return await resolveAuctionTimerExpiry(roomId);
  } catch (error) {
    scheduleExpiryRecovery(roomId, activePlayerId, attempt);
    console.error(`[Auction] Timer-expiry resolution failed for ${roomId}/${activePlayerId}:`, error.message);
    io.to(roomId).emit("auctionAdjudicationError", {
      roomId,
      playerId: activePlayerId,
      message: "The auction could not resolve this player automatically. The host can retry the action."
    });
  } finally {
    expiryResolutionLocks.delete(lockKey);
  }
}

async function resolveAuctionTimerExpiry(roomId) {
  stopServerTimer(roomId);
  cancelAIBotDecisions(roomId);
  const room = roomStates[roomId];
  if (!room) return;
  const expiringPlayer = getActivePlayer(room);
  const expiringPlayerId = String(expiringPlayer?._id || expiringPlayer?.id || "");
  const expectedDeadline = Number(room.deadlineAt);
  const now = new Date();
  const expiryClaim = await fencedResolutionWrite(session => AuctionState.findOneAndUpdate({
    roomId,
    activePlayerId: expiringPlayerId,
    currentBid: Number(room.currentBid || 0),
    leadingTeam: String(room.leadingTeam || "None"),
    deadlineAt: { $eq: new Date(expectedDeadline), $lte: now },
    auctionStarted: true,
    isPaused: { $ne: true },
    rtmState: null,
    timerStatus: { $in: ["ACTIVE", null] }
  }, { $set: { timerStatus: "EXPIRING", timeLeft: 0, deadlineAt: null } }, { new: true, ...(session ? { session } : {}) }));
  if (!expiryClaim) {
    const latest = await AuctionState.findOne({ roomId })
      .select("activePlayerId deadlineAt timerStatus currentBid leadingTeam")
      .lean();

    const sameExpiredPlayerAlreadyClaimed = Boolean(
      latest &&
      latest.timerStatus === "EXPIRING" &&
      String(latest.activePlayerId || "") === expiringPlayerId &&
      !latest.deadlineAt
    );

    if (!sameExpiredPlayerAlreadyClaimed) {
      if (latest?.deadlineAt && latest.timerStatus === "ACTIVE" && String(latest.activePlayerId || "") === expiringPlayerId) {
        room.deadlineAt = new Date(latest.deadlineAt).getTime();
        room.currentBid = Number(latest.currentBid || 0);
        room.leadingTeam = latest.leadingTeam || "None";
        room.timeLeft = secondsRemaining(room.deadlineAt, Date.now());
        room.expiringDeadlineAt = null;
        room.timerStatus = "ACTIVE";
        if (room.deadlineAt <= Date.now()) scheduleExpiryRecovery(roomId, expiringPlayerId, 1);
        else startServerTimer(roomId, true);
      }
      return;
    }

    // The previous process may have crashed after claiming expiry but before
    // adjudicating it. Resume that exact player's pending resolution.
    room.currentBid = Number(latest.currentBid || 0);
    room.leadingTeam = latest.leadingTeam || "None";
    room.timerStatus = "EXPIRING";
  }
  room.timeLeft = 0;
  room.deadlineAt = null;
  room.timerStatus = "EXPIRING";

  // Both outcomes are settled by the server, even with no connected clients.
  if (!room.currentBid || room.currentBid <= 0 || !room.leadingTeam || room.leadingTeam === "None") {
    await settleExpiredAuction(auctionController, app, { roomId, playerId: expiringPlayerId, amount: 0 });
    return;
  }

  // Bidding occurred; check if player qualifies for Right To Match (RTM)
  try {
    const player = getActivePlayer(room);
    if (!player) {
      io.to(roomId).emit("timerExpired", { roomId });
      return;
    }

    let eligibility = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      eligibility = await checkRTMEligibility(roomId, player, room.leadingTeam, room.currentBid);
      if (!eligibility?.retryable) break;
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 300));
    }
    if (eligibility && eligibility.eligible) {
      console.log(`[RTM] Intercepted sale of ${player.name} in room ${roomId}. RTM opportunity triggered for ${eligibility.rtmTeam}.`);
      try {
        await startRTMOpportunity(roomId, eligibility, player);
      } catch (error) {
        if (room.timerStatus === "RESOLVING") return;
        console.error(`[RTM] Could not persist RTM opportunity for ${player.name}:`, error.message);
        io.to(roomId).emit("rtmEligibilityCheckFailed", {
          roomId, playerId: expiringPlayerId,
          message: "RTM eligibility was confirmed, but the opportunity could not be saved. The player has not been sold. Ask the host to retry RTM."
        });
      }
      return;
    } else if (eligibility?.retryable) {
      io.to(roomId).emit("rtmEligibilityCheckFailed", {
        roomId, playerId: expiringPlayerId,
        message: "RTM eligibility could not be verified. The player has not been sold. Retry the RTM check."
      });
      return;
    } else if (eligibility && eligibility.reason) {
      console.log(`[RTM] Player ${player.name} not eligible for RTM in room ${roomId}: ${eligibility.reason}`);
    }
  } catch (err) {
    console.error(`[RTM] Error evaluating RTM eligibility in room ${roomId}:`, err);
    io.to(roomId).emit("rtmEligibilityCheckFailed", {
      roomId, playerId: expiringPlayerId,
      message: "RTM eligibility could not be verified. The player has not been sold. Retry the RTM check."
    });
    return;
  }

  // The persisted expiry claim owns this sale. No browser action is required.
  await settleExpiredAuction(auctionController, app, {
    roomId, playerId: expiringPlayerId, teamName: room.leadingTeam, amount: room.currentBid
  });
}

async function startRTMOpportunity(roomId, eligibility, player) {
  const room = roomStates[roomId];
  if (!room) throw new Error("Room is not loaded.");

  const playerId = String(player._id || player.id || "");
  const rtmState = {
    sessionId: require("node:crypto").randomUUID(),
    active: true,
    phase: "RTM_PENDING",
    resolving: false,
    player: {
      _id: player._id || player.id,
      id: player.id,
      catalogId: player.catalogId,
      auctionNumber: player.auctionNumber,
      serialNumber: player.serialNumber,
      edition: room.edition || player.edition,
      dateOfBirth: parseDateOfBirth(player.dateOfBirth, {
        sourceFormat: (room.edition || player.edition) === "2026-mini" ? "DMY" : "auto"
      }),
      cappedStatus: player.cappedStatus,
      name: player.name || player.playerName,
      role: player.role,
      country: player.country,
      category: player.category || (player.country && player.country.toLowerCase() === "india" ? (player.isCapped ? "Capped Indian" : "Uncapped Indian") : "Overseas"),
      basePrice: player.basePrice,
      image: player.image,
      setName: player.setName
    },
    rtmTeam: eligibility.rtmTeam,
    originalFranchise: eligibility.previousFranchise,
    highestBidder: room.leadingTeam,
    originalHighestBid: Number(room.currentBid),
    currentBid: Number(room.currentBid),
    counterBid: null,
    timeLeft: RTM_TIMER_SECONDS,
    deadlineAt: Date.now() + RTM_TIMER_SECONDS * 1000,
    rtmCardsRemaining: eligibility.rtmCardsRemaining,
    startedAt: Date.now()
  };

  // Atomically win the expiry adjudication. A sale/pass transition and an RTM
  // activation can never both claim the same player.
  const claimed = await AuctionState.findOneAndUpdate({
    roomId,
    activePlayerId: playerId,
    currentBid: Number(room.currentBid),
    leadingTeam: String(room.leadingTeam || "None"),
    timerStatus: { $in: ["ACTIVE", "EXPIRING"] },
    isPaused: { $ne: true },
    rtmState: null
  }, {
    $set: {
      rtmState,
      isPaused: true,
      deadlineAt: null,
      timeLeft: 0,
      timerStatus: "RTM"
    }
  }, { new: true });

  if (!claimed) {
    const latest = await AuctionState.findOne({ roomId }).select("activePlayerId timerStatus rtmState").lean();
    if (latest?.rtmState?.active) {
      room.rtmState = latest.rtmState;
      room.isPaused = true;
      room.timerStatus = "RTM";
      if (!activeRtmIntervals[roomId]) runRTMTimer(roomId, latest.rtmState.sessionId);
      io.to(roomId).emit("rtmOpportunity", {
        active: true,
        roomId,
        sessionId: latest.rtmState.sessionId,
        phase: latest.rtmState.phase,
        player: latest.rtmState.player,
        rtmTeam: latest.rtmState.rtmTeam,
        highestBidder: latest.rtmState.highestBidder,
        highestBid: latest.rtmState.currentBid,
        originalHighestBid: latest.rtmState.originalHighestBid,
        counterBid: latest.rtmState.counterBid,
        timeLeft: latest.rtmState.timeLeft,
        rtmCardsRemaining: latest.rtmState.rtmCardsRemaining
      });
      return { alreadyActive: true, sessionId: latest.rtmState.sessionId };
    }
    throw new Error(`RTM could not claim player ${playerId}; another auction action may already be resolving.`);
  }

  stopServerTimer(roomId);
  stopRTMTimer(roomId);
  cancelAIBotDecisions(roomId);
  room.rtmState = rtmState;
  room.isPaused = true;
  room.deadlineAt = null;
  room.timeLeft = 0;
  room.timerStatus = "RTM";

  io.to(roomId).emit("rtmOpportunity", {
    active: true,
    roomId,
    sessionId: rtmState.sessionId,
    phase: rtmState.phase,
    player: rtmState.player,
    rtmTeam: rtmState.rtmTeam,
    highestBidder: rtmState.highestBidder,
    highestBid: rtmState.currentBid,
    originalHighestBid: rtmState.originalHighestBid,
    timeLeft: RTM_TIMER_SECONDS,
    rtmCardsRemaining: rtmState.rtmCardsRemaining
  });

  runRTMTimer(roomId, rtmState.sessionId);
  return { success: true, sessionId: rtmState.sessionId };
}

function runRTMTimer(roomId, expectedSessionId = null) {
  if (shuttingDown) return;
  const room = roomStates[roomId];
  const state = room?.rtmState;
  if (!room || !state?.active || (expectedSessionId && state.sessionId !== expectedSessionId)) return;
  const sessionId = state.sessionId;
  stopRTMTimer(roomId);

  let ticking = false;
  const timer = setInterval(async () => {
    if (ticking) return;
    ticking = true;
    try {
      let liveState = (await AuctionState.findOne({ roomId }).select("rtmState").lean())?.rtmState;
      if (!liveState?.active || liveState.sessionId !== sessionId) {
        stopRTMTimer(roomId, sessionId);
        return;
      }
      if (!Number.isFinite(liveState.deadlineAt)) {
        const deadlineAt = legacyRTMDeadline(liveState.timeLeft);
        const migrated = await AuctionState.findOneAndUpdate({
          roomId, "rtmState.sessionId": sessionId, "rtmState.phase": liveState.phase,
          "rtmState.deadlineAt": null
        }, { $set: { "rtmState.deadlineAt": deadlineAt } }, { new: true }).lean();
        if (!migrated) return;
        liveState = migrated.rtmState;
      }
      const timeLeft = remainingRTMSeconds(liveState.deadlineAt);
      const localRoom = roomStates[roomId];
      if (!localRoom) return;
      localRoom.rtmState = { ...liveState, timeLeft };
      const { phase, highestBidder } = liveState;
      io.local.to(roomId).emit("rtmTimerTick", { roomId, sessionId, phase, timeLeft });
      if (timeLeft > 0) return;
      if (phase === "RTM_PENDING" || phase === "RTM_FINAL_DECISION_PENDING") {
        await resolveRTMDecision(roomId, "DECLINE", "TIMEOUT", "System", sessionId, phase);
      } else if (phase === "RTM_COUNTER_BID_PENDING") {
        await handleRTMCounterBidSubmission(roomId, null, true, highestBidder, true, sessionId);
      }
    } catch (error) {
      console.error("[RTM] Timer recovery failed:", error.message);
    } finally {
      ticking = false;
    }
  }, 1000);
  activeRtmIntervals[roomId] = { timer, sessionId };
}

async function withCurrentRTMPhase(roomId, sessionId, phase, work) {
  const result = await withRoomResolutionLease(roomId, async () => {
    const persisted = await AuctionState.findOne({ roomId }).select("rtmState").lean();
    const state = persisted?.rtmState;
    if (!roomStates[roomId] || !state?.active || state.phase !== phase ||
      (sessionId && state.sessionId !== sessionId)) {
      return { success: false, message: "The RTM phase has changed. Please synchronize." };
    }
    roomStates[roomId].rtmState = state;
    return work();
  });
  return result || { success: false, message: "Room resolution is already in progress." };
}

async function handleRTMInitialDecision(roomId, decision, teamName = "", isHost = false, expectedSessionId = null) {
  return withCurrentRTMPhase(roomId, expectedSessionId, "RTM_PENDING", () =>
    handleLeasedRTMInitialDecision(roomId, decision, teamName, isHost, expectedSessionId));
}

async function handleLeasedRTMInitialDecision(roomId, decision, teamName, isHost, expectedSessionId) {
  const room = roomStates[roomId];
  if (!room || !room.rtmState || !room.rtmState.active || room.rtmState.phase !== "RTM_PENDING" || (expectedSessionId && room.rtmState.sessionId !== expectedSessionId)) {
    return { success: false, message: "No active initial RTM offer in this room." };
  }
  if (room.rtmState.resolving) return { success: false, message: "RTM decision is already being resolved." };
  decision = String(decision || "").trim().toUpperCase();
  if (!["MATCH", "DECLINE"].includes(decision)) return { success: false, message: "Choose MATCH or DECLINE." };

  // If previous franchise declines, player goes to highest bidder at original bid
  if (decision === "DECLINE") {
    return await resolveRTMDecision(roomId, "DECLINE", "MANUAL", teamName, room.rtmState.sessionId, "RTM_PENDING");
  }

  // If previous franchise selects USE RTM / ACCEPT: Transition to Counter-Bid phase!
  const sessionId = room.rtmState.sessionId;
  stopRTMTimer(roomId, sessionId);
  room.rtmState.phase = "RTM_COUNTER_BID_PENDING";
  room.rtmState.timeLeft = RTM_TIMER_SECONDS;

  try {
    const deadlineAt = Date.now() + RTM_TIMER_SECONDS * 1000;
    const updated = await updateResolutionState({ roomId, "rtmState.sessionId": sessionId, "rtmState.phase": "RTM_PENDING" }, {
      $set: {
        "rtmState.phase": "RTM_COUNTER_BID_PENDING",
        "rtmState.timeLeft": RTM_TIMER_SECONDS,
        "rtmState.deadlineAt": deadlineAt
      }
    });
    if (!updated.matchedCount) throw new Error("RTM phase changed.");
    room.rtmState.deadlineAt = deadlineAt;
  } catch (error) {
    room.rtmState.phase = "RTM_PENDING";
    room.rtmState.timeLeft = RTM_TIMER_SECONDS;
    runRTMTimer(roomId, sessionId);
    return { success: false, message: "Could not save the RTM decision. Please retry." };
  }

 io.to(roomId).emit("rtmPhaseChange", {
  roomId,
  sessionId,
  active: true,
  phase: "RTM_COUNTER_BID_PENDING",
  player: room.rtmState.player,
  rtmTeam: room.rtmState.rtmTeam,
  highestBidder: room.rtmState.highestBidder,
  highestBid: room.rtmState.currentBid,
  originalHighestBid: room.rtmState.originalHighestBid,
  counterBidAmount: room.rtmState.currentBid,
  timeLeft: RTM_TIMER_SECONDS,
  rtmCardsRemaining: room.rtmState.rtmCardsRemaining
});

  runRTMTimer(roomId, sessionId);
  return { success: true, phase: "RTM_COUNTER_BID_PENDING" };
}

async function handleRTMCounterBidSubmission(roomId, counterBidAmount, noIncrease = false, teamName = "", isHost = false, expectedSessionId = null) {
  return withCurrentRTMPhase(roomId, expectedSessionId, "RTM_COUNTER_BID_PENDING", () =>
    handleLeasedRTMCounterBidSubmission(roomId, counterBidAmount, noIncrease, teamName, isHost, expectedSessionId));
}

async function handleLeasedRTMCounterBidSubmission(roomId, counterBidAmount, noIncrease, teamName, isHost, expectedSessionId) {
  const room = roomStates[roomId];
  if (!room || !room.rtmState || !room.rtmState.active || room.rtmState.phase !== "RTM_COUNTER_BID_PENDING" || (expectedSessionId && room.rtmState.sessionId !== expectedSessionId)) {
    return { success: false, message: "No active counter-bid window in this room." };
  }
  if (room.rtmState.resolving) return { success: false, message: "RTM decision is already being resolved." };

  const sessionId = room.rtmState.sessionId;

  if (noIncrease) {
    room.rtmState.counterBid = null;
    room.rtmState.currentBid = room.rtmState.originalHighestBid;
  } else {
    const validation = await validateCounterBid(
      roomId,
      room.rtmState.highestBidder,
      room.rtmState.currentBid,
      counterBidAmount
    );

    if (!validation.valid) {
      runRTMTimer(roomId, sessionId); // Resume only this RTM session after validation failed
      return { success: false, message: validation.message, reason: validation.reason };
    }

    room.rtmState.counterBid = Number(counterBidAmount);
    room.rtmState.currentBid = Number(counterBidAmount);
  }

  // Transition to Final Decision Phase for previous franchise
  stopRTMTimer(roomId, sessionId);
  room.rtmState.phase = "RTM_FINAL_DECISION_PENDING";
  room.rtmState.timeLeft = RTM_TIMER_SECONDS;

  try {
    const deadlineAt = Date.now() + RTM_TIMER_SECONDS * 1000;
    const updated = await updateResolutionState({ roomId, "rtmState.sessionId": sessionId, "rtmState.phase": "RTM_COUNTER_BID_PENDING" }, {
      $set: {
        "rtmState.phase": "RTM_FINAL_DECISION_PENDING",
        "rtmState.currentBid": room.rtmState.currentBid,
        "rtmState.counterBid": room.rtmState.counterBid,
        "rtmState.timeLeft": RTM_TIMER_SECONDS,
        "rtmState.deadlineAt": deadlineAt
      }
    });
    if (!updated.matchedCount) throw new Error("RTM phase changed.");
    room.rtmState.deadlineAt = deadlineAt;
  } catch (error) {
    room.rtmState.phase = "RTM_COUNTER_BID_PENDING";
    room.rtmState.currentBid = room.rtmState.originalHighestBid;
    room.rtmState.counterBid = null;
    room.rtmState.timeLeft = RTM_TIMER_SECONDS;
    runRTMTimer(roomId, sessionId);
    return { success: false, message: "Could not save the counter-bid decision. Please retry." };
  }

  io.to(roomId).emit("rtmPhaseChange", {
  roomId,
  sessionId,
  active: true,
  phase: "RTM_FINAL_DECISION_PENDING",
  player: room.rtmState.player,
  rtmTeam: room.rtmState.rtmTeam,
  highestBidder: room.rtmState.highestBidder,
  highestBid: room.rtmState.currentBid,
  originalHighestBid: room.rtmState.originalHighestBid,
  counterBid: room.rtmState.counterBid,
  counterBidAmount: room.rtmState.currentBid,
  increased: Boolean(room.rtmState.counterBid),
  timeLeft: RTM_TIMER_SECONDS,
  rtmCardsRemaining: room.rtmState.rtmCardsRemaining
});

  runRTMTimer(roomId, sessionId);
  return {
    success: true,
    phase: "RTM_FINAL_DECISION_PENDING",
    finalBid: room.rtmState.currentBid
  };
}

function updateResolutionState(filter, update) {
  return fencedResolutionWrite(session => AuctionState.updateOne(filter, update, session ? { session } : {}));
}

async function resolveRTMDecision(roomId, decision, triggerReason = "MANUAL", managerName = "", expectedSessionId = null, expectedPhase = null) {
  const result = await withRoomResolutionLease(roomId, () =>
    resolveLeasedRTMDecision(roomId, decision, triggerReason, managerName, expectedSessionId, expectedPhase));
  return result || { success: false, message: "Room resolution is already in progress." };
}

async function resolveLeasedRTMDecision(roomId, decision, triggerReason, managerName, expectedSessionId, expectedPhase) {
  const room = roomStates[roomId];
  if (!room || !room.rtmState || !room.rtmState.active || (expectedSessionId && room.rtmState.sessionId !== expectedSessionId)) {
    return { success: false, message: "No active RTM opportunity in this room." };
  }
  const persisted = await AuctionState.findOne({ roomId }).select("rtmState").lean();
  if (!persisted?.rtmState?.active || persisted.rtmState.sessionId !== room.rtmState.sessionId ||
    persisted.rtmState.phase !== room.rtmState.phase || (expectedPhase && persisted.rtmState.phase !== expectedPhase)) {
    return { success: false, message: "The RTM opportunity has changed. Please synchronize." };
  }
  room.rtmState = persisted.rtmState;
  let resolvingPlayer = null;
  const sessionId = room.rtmState.sessionId;
  stopRTMTimer(roomId, sessionId);

  if (room.rtmState.resolving) {
    return { success: false, message: "RTM decision is already being resolved." };
  }
  room.rtmState.resolving = true;

  const { player, rtmTeam, highestBidder, currentBid, originalHighestBid } = room.rtmState;
  resolvingPlayer = player;
  decision = String(decision || "").trim().toUpperCase();
  if (!["MATCH", "DECLINE"].includes(decision)) {
    room.rtmState.resolving = false;
    return { success: false, message: "Choose MATCH or DECLINE." };
  }
  const finalSaleAmount = Number(currentBid || originalHighestBid);

  try {
    let result;
    if (decision === "MATCH") {
      result = await executeRTMMatch(roomId, player, rtmTeam, highestBidder, finalSaleAmount);
    } else {
      const consumeRtmCard = shouldConsumeRtmCard({
        decision,
        phase: room.rtmState.phase,
        policy: process.env.RTM_CARD_CONSUMPTION_POLICY
      });
      result = await executeRTMDecline(roomId, player, rtmTeam, highestBidder, finalSaleAmount, consumeRtmCard);
    }

    // Mark the sale as committed but keep the queue transition recoverable.
    // If the process stops between the sale transaction and player advancement,
    // joinRoom can detect RESOLVING and finish the transition exactly once.
    room.timerStatus = "RESOLVING";
    room.isPaused = true;
    await updateResolutionState({ roomId }, {
      $set: {
        timerStatus: "RESOLVING",
        isPaused: true,
        "rtmState.resolving": true
      }
    });

    room.rtmState = null;
    room.isPaused = false;
    room.currentBid = 0;
    room.leadingTeam = "None";
    room.timerLimit = normalizeTimerLimit(room.nextTimerLimit, AUCTION_TIMER_SECONDS);
    room.timeLeft = room.timerLimit;
    room.deadlineAt = null;

    await updateResolutionState({ roomId }, {
      $set: {
        rtmState: null,
        isPaused: false,
        timerLimit: room.timerLimit,
        timeLeft: room.timeLeft,
        currentBid: 0,
        leadingTeam: "None",
        deadlineAt: null,
        timerStatus: "RESOLVING"
      }
    });

    await advancePlayer(roomId);
    const nextPlayer = getActivePlayer(room);
    await updateResolutionState({ roomId }, {
      $set: {
        activePlayerId: nextPlayer ? String(nextPlayer._id || nextPlayer.id || "") : null,
        timerStatus: "RESOLVED",
        lastResult: { playerId: String(player._id || player.id || ""), player: player.name,
          status: "SOLD", team: result.winningTeam, amount: Number(result.amount) }
      }
    });
    room.timerStatus = "RESOLVED";

    const [soldCount, unsoldCount] = await Promise.all([
      SoldPlayer.countDocuments({ roomId }),
      UnsoldPlayer.distinct("name", { roomId, recalled: { $ne: true } }).then(names => names.filter(Boolean).length)
    ]);
    room.soldCount = soldCount;
    room.unsoldCount = unsoldCount;

    await updateResolutionState({ roomId }, { $set: { soldCount, unsoldCount } }).catch(() => {});
    const pressConferenceStarted = await maybeStartPressConference(roomId, {
      playerId: player._id || player.id,
      nextPlayer,
      isSold: true
    }).catch(error => {
      console.error("Could not start Top 3 Franchise Spotlight after RTM:", error.message);
      return false;
    });

    // Broadcast decision result to all clients
    io.to(roomId).emit("rtmDecisionResult", {
      roomId,
      decision: result.isRtm ? "MATCHED" : "DECLINED",
      winningTeam: result.winningTeam,
      originalBidder: highestBidder,
      rtmTeam,
      amount: result.amount,
      player,
      rtmCardsRemaining: result.rtmCardsRemaining,
      nextPlayer,
      triggerReason
    });

    // This room-wide event is emitted only after the RTM sale transaction commits.
    const winningTeamRecord = await Team.findOne({ roomId, teamName: result.winningTeam }).select("_id").lean();
    const soldProfile = officialProfile(player, room.edition || "2025-mega") || player;
    io.to(roomId).emit("triggerBanner", {
      roomId,
      saleConfirmed: true,
      soldInfo: {
        saleId: `${roomId}|${String(player._id || player.id || player.catalogId || player.name)}`,
        playerId: String(player._id || player.id || player.catalogId || ""),
        teamId: String(winningTeamRecord?._id || ""),
        edition: room.edition || "2025-mega",
        player: player.name,
        team: result.winningTeam,
        amount: result.amount,
        role: soldProfile.role || player.role,
        country: soldProfile.country || player.country,
        isRtm: result.isRtm,
        matchedFrom: result.isRtm ? highestBidder : null
      }
    });

    // Mark the RTM player as transitioned so no delayed expiry/fallback path
    // can advance this same player a second time.
    if (!transitionedPlayers[roomId]) transitionedPlayers[roomId] = new Set();
    transitionedPlayers[roomId].add(String(player._id || player.id || ""));

    // Broadcast auctionAdvanced so all clients update counts and display next player
    io.to(roomId).emit("auctionAdvanced", {
      nextPlayer,
      roomId,
      playerId: player._id || player.id,
      isSold: true,
      winningTeam: result.winningTeam,
      result: { playerId: String(player._id || player.id || ""), player: player.name, status: "SOLD", team: result.winningTeam, amount: Number(result.amount) },
      isRtm: result.isRtm,
      soldCount,
      unsoldCount
    });
    if (!nextPlayer && !pressConferenceStarted) {
      franchiseExitController.finishRoomIfReady(roomId, io).then(complete => {
        if (!complete) AuctionRoom.updateOne({ roomCode: roomId, auctionStatus: { $ne: "COMPLETED" } }, { $set: { auctionStatus: "EXIT_PROCESSING" } }).catch(() => {});
      }).catch(() => {});
    }

    if (result.isRtm) {
      try {
        const purchasedTeam = await require("./models/Team").findOne({ roomId, teamName: result.winningTeam });
        if (purchasedTeam && (purchasedTeam.squad || []).length >= 25 && purchasedTeam.exitStatus === "ACTIVE") {
          await franchiseExitController.beginExitInternal({ roomId, teamName: result.winningTeam, trigger: "AUTO_25", actor: "SYSTEM", io });
        }
      } catch (exitError) {
        console.error("Automatic RTM franchise exit could not be started:", exitError.code || exitError.name || "EXIT_ERROR");
      }
    }

    // Start only if the same next player is still active after the celebration.
    if (!pressConferenceStarted && nextPlayer) {
      schedulePlayerRoundStart(roomId, String(nextPlayer._id || nextPlayer.id || ""), 4500);
    }

    return {
      success: true,
      decision: result.isRtm ? "MATCHED" : "DECLINED",
      result,
      nextPlayer
    };
  } catch (error) {
    const committedSale = await SoldPlayer.findOne(
      auctionRecordFilter({ roomId, player: resolvingPlayer, nameField: "playerName" })
    ).lean().catch(() => null);

    if (committedSale) {
      room.rtmState = null;
      room.isPaused = false;
      const activeNow = getActivePlayer(room);
      const activeNowId = String(activeNow?._id || activeNow?.id || "");
      const resolvingPlayerId = String(resolvingPlayer?._id || resolvingPlayer?.id || "");
      if (activeNow && activeNowId !== resolvingPlayerId) {
        room.currentBid = 0;
        room.leadingTeam = "None";
        room.timerStatus = "RESOLVING";
        room.soldCount = await SoldPlayer.countDocuments({ roomId });
        room.unsoldCount = await UnsoldPlayer.countDocuments({ roomId, recalled: { $ne: true } });
        const nextPlayer = formatActivePlayer(activeNow) || null;
        await updateResolutionState({ roomId }, {
          $set: { rtmState: null, isPaused: false, timerStatus: "RESOLVING" }
        }).catch(() => {});
        await publishAuctionAdvance(roomId, {
          playerId: resolvingPlayerId,
          nextPlayer,
          isSold: true,
          winningTeam: committedSale.teamName,
          soldCount: room.soldCount,
          unsoldCount: room.unsoldCount
        });
        return { success: true, recovered: true, message: "Committed RTM sale transition recovered." };
      }

      room.timerStatus = "RESOLVING";
      await updateResolutionState({ roomId }, {
        $set: { rtmState: null, isPaused: false, timerStatus: "RESOLVING" }
      }).catch(persistError => console.error("[RTM] Could not persist committed-sale recovery state:", persistError.message));
      const recovered = await recoverAuctionResolution(roomId).catch(recoveryError => {
        console.error("[RTM] Could not recover committed RTM sale:", recoveryError.message);
        return false;
      });
      if (recovered) return { success: true, recovered: true, message: "Committed RTM sale recovered." };
    } else if (room.rtmState && room.rtmState.sessionId === sessionId) {
      room.rtmState.resolving = false;
      room.rtmState.timeLeft = RTM_TIMER_SECONDS;
      room.rtmState.deadlineAt = Date.now() + RTM_TIMER_SECONDS * 1000;
      room.timerStatus = "RTM";
      await updateResolutionState({ roomId }, {
        $set: {
          "rtmState.resolving": false,
          "rtmState.timeLeft": RTM_TIMER_SECONDS,
          "rtmState.deadlineAt": room.rtmState.deadlineAt,
          timerStatus: "RTM",
          isPaused: true
        }
      }).catch(persistError => console.error("[RTM] Could not restore failed decision state:", persistError.message));
      runRTMTimer(roomId, sessionId);
    }
    console.error(`[RTM] Error executing RTM resolution for room ${roomId}:`, error);
    return { success: false, message: error.message };
  }
}

app.set("resolveRTMDecision", resolveRTMDecision);
app.set("handleRTMInitialDecision", handleRTMInitialDecision);
app.set("handleRTMCounterBidSubmission", handleRTMCounterBidSubmission);

async function startPlayerAuctionRound(roomId) {
  const pendingRoundStart = roundStartTimers.get(roomId);
  if (pendingRoundStart) {
    clearTimeout(pendingRoundStart);
    roundStartTimers.delete(roomId);
  }
  stopServerTimer(roomId);
  stopRTMTimer(roomId);
  cancelAIBotDecisions(roomId);
  const room = roomStates[roomId];
  if (!room) return;
  if (["PREPARING", "ACTIVE", "COMPLETED"].includes(room.pressConference?.phase)) return;

  room.currentBid = 0;
  room.leadingTeam = "None";
  const limit = normalizeTimerLimit(room.nextTimerLimit, normalizeTimerLimit(room.timerLimit, AUCTION_TIMER_SECONDS));
  room.timerLimit = limit;
  room.nextTimerLimit = limit;
  room.timeLeft = limit;
  room.deadlineAt = Date.now() + limit * 1000;
  room.expiringDeadlineAt = null;
  room.isPaused = false;
  room.auctionStarted = true;
  room.rtmState = null;
  room.timerStatus = "ACTIVE";
  const activePlayer = getActivePlayer(room);

  await AuctionState.updateOne({ roomId }, {
    $set: {
      rtmState: null,
      isPaused: false,
      timerLimit: limit,
      nextTimerLimit: limit,
      timeLeft: limit,
      deadlineAt: new Date(room.deadlineAt),
      timerStatus: "ACTIVE",
      currentBid: 0,
      leadingTeam: "None",
      auctionStarted: true,
      activePlayerId: activePlayer ? String(activePlayer._id || activePlayer.id || "") : null
    }
  });

  // Emit immediate tick showing full timer limit (6s)
  io.to(roomId).emit("timerTick", {
    timeLeft: room.timeLeft,
    timerLimit: room.timerLimit,
    isPaused: false,
    deadlineAt: new Date(room.deadlineAt).toISOString(),
    serverNow: Date.now(),
    currentBid: 0,
    leadingTeam: "None",
    playerId: activePlayer ? String(activePlayer._id || activePlayer.id || "") : null,
    thinkTimeUsedTeams: (room.thinkTimeUses || []).filter(use => String(use.playerId) === String(activePlayer?._id || activePlayer?.id || "")).map(use => String(use.teamName).toUpperCase())
  });

  startServerTimer(roomId, false);
  scheduleAIBotDecisions(roomId);
}

function schedulePlayerRoundStart(roomId, expectedPlayerId, delayMs) {
  if (shuttingDown || !expectedPlayerId) return;
  const pending = roundStartTimers.get(roomId);
  if (pending) clearTimeout(pending);
  const timer = setTimeout(async () => {
    roundStartTimers.delete(roomId);
    const live = roomStates[roomId];
    const active = getActivePlayer(live);
    const activeId = String(active?._id || active?.id || "");
    if (
      !live?.auctionStarted ||
      live.isPaused ||
      live.pressConference ||
      !active ||
      activeId !== String(expectedPlayerId)
    ) return;
    try {
      await startPlayerAuctionRound(roomId);
    } catch (error) {
      console.error(`[Auction] Could not start round for ${roomId}/${expectedPlayerId}:`, error.message);
    }
  }, delayMs);
  roundStartTimers.set(roomId, timer);
}

app.set("startPlayerAuctionRound", startPlayerAuctionRound);
app.set("stopServerTimer", stopServerTimer);
app.set("startServerTimer", startServerTimer);
app.set("cancelAIBotDecisions", cancelAIBotDecisions);

app.set("pauseUnsoldCompletion", async roomId => {
  const room = roomStates[roomId];
  if (!room) throw new Error("Auction room is not loaded.");
  cancelAIBotDecisions(roomId);
  if (room.deadlineAt) room.timeLeft = secondsRemaining(room.deadlineAt, Date.now());
  room.deadlineAt = null;
  room.isPaused = true;
  stopServerTimer(roomId);
  await AuctionState.updateOne({ roomId }, { $set: {
    isPaused: true,
    timeLeft: room.timeLeft,
    deadlineAt: null,
    completionStage: "UNSOLD_PAUSED"
  } });
  io.to(roomId).emit("pauseStateChanged", { isPaused: true, timeLeft: room.timeLeft, deadlineAt: null, serverNow: Date.now(), completionStage: "UNSOLD_PAUSED" });
});

app.set("resumeUnsoldCompletion", async roomId => {
  const room = roomStates[roomId];
  if (!room) throw new Error("Auction room is not loaded.");
  room.isPaused = false;
  room.deadlineAt = Date.now() + Math.max(0, Number(room.timeLeft) || 0) * 1000;
  const activePlayer = getActivePlayer(room);
  await AuctionState.updateOne({ roomId }, { $set: {
    isPaused: false,
    deadlineAt: new Date(room.deadlineAt),
    timerStatus: "ACTIVE",
    completionStage: "UNSOLD_OPEN",
    activePlayerId: activePlayer ? String(activePlayer._id || activePlayer.id || "") : null
  } });
  io.to(roomId).emit("pauseStateChanged", { isPaused: false, timeLeft: room.timeLeft, deadlineAt: new Date(room.deadlineAt).toISOString(), serverNow: Date.now(), completionStage: "UNSOLD_OPEN" });
  startServerTimer(roomId, true);
  scheduleAIBotDecisions(roomId);
});

function startServerTimer(roomId, emitImmediate = true) {
  stopServerTimer(roomId);
  if (shuttingDown) return;

  const room = roomStates[roomId];
  if (!room || !getActivePlayer(room)) return;
  if (
    room.isPaused ||
    room.rtmState?.active ||
    room.timerStatus === "RESOLVING" ||
    room.timerStatus === "RTM" ||
    (room.timerStatus === "EXPIRING" && !room.deadlineAt)
  ) return;
  if (!room.deadlineAt || !Number.isFinite(Number(room.deadlineAt))) {
    const restoredTimeLeft = Number(room.timeLeft) > 0
      ? Number(room.timeLeft)
      : normalizeTimerLimit(room.timerLimit, AUCTION_TIMER_SECONDS);
    room.timeLeft = restoredTimeLeft;
    room.deadlineAt = Date.now() + restoredTimeLeft * 1000;
    room.timerStatus = "ACTIVE";
    AuctionState.updateOne({ roomId }, {
      $set: {
        deadlineAt: new Date(room.deadlineAt),
        timeLeft: restoredTimeLeft,
        timerStatus: "ACTIVE",
        activePlayerId: String(getActivePlayer(room)?._id || getActivePlayer(room)?.id || "")
      }
    }).catch(error => console.error("Could not persist restored auction timer:", error.message));
  }

  if (emitImmediate) {
    io.to(roomId).emit("timerTick", {
      timeLeft: room.timeLeft,
      timerLimit: room.timerLimit,
      isPaused: room.isPaused,
      deadlineAt: room.deadlineAt ? new Date(room.deadlineAt).toISOString() : null,
      serverNow: Date.now(),
      currentBid: room.currentBid,
      leadingTeam: room.leadingTeam
    });
  }

  const tick = () => {
    const r = roomStates[roomId];
    if (!r) {
      stopServerTimer(roomId);
      return false;
    }
    if (r.isPaused || r.rtmState?.active) {
      stopServerTimer(roomId);
      return false;
    }
    const deadline = Number(r.deadlineAt);
    const remaining = secondsRemaining(deadline, Date.now());
    if (remaining !== r.timeLeft) {
      r.timeLeft = remaining;
      io.to(roomId).emit("timerTick", {
        timeLeft: remaining,
        timerLimit: r.timerLimit,
        isPaused: false,
        currentBid: r.currentBid,
        leadingTeam: r.leadingTeam,
        deadlineAt: new Date(deadline).toISOString(),
        serverNow: Date.now(),
        playerId: String(getActivePlayer(r)?._id || getActivePlayer(r)?.id || ""),
        thinkTimeUsedTeams: (r.thinkTimeUses || []).filter(use => String(use.playerId) === String(getActivePlayer(r)?._id || getActivePlayer(r)?.id || "")).map(use => String(use.teamName).toUpperCase())
      });
      if (remaining <= 0) {
        if (r.expiringDeadlineAt === deadline) return true;
        r.expiringDeadlineAt = deadline;
        stopServerTimer(roomId);
        handleAuctionTimerExpiry(roomId);
      }
      return true;
    }
    if (remaining <= 0) {
      if (r.expiringDeadlineAt === deadline) return false;
      r.expiringDeadlineAt = deadline;
      stopServerTimer(roomId);
      handleAuctionTimerExpiry(roomId);
    }
    return false;
  };
  activeIntervals[roomId] = setInterval(tick, 200);
  const initialTickEmitted = tick();
  return Number(emitImmediate) + Number(initialTickEmitted);
}

function stopPressConferenceTimer(roomId) {
  const timer = pressConferenceIntervals.get(roomId);
  if (timer) clearInterval(timer);
  pressConferenceIntervals.delete(roomId);
}

async function persistPressConference(roomId) {
  const room = roomStates[roomId];
  await AuctionState.updateOne({ roomId }, { $set: { pressConference: room?.pressConference || null, isPaused: Boolean(room?.isPaused), deadlineAt: null, timerStatus: "RESOLVED" } }, { upsert: true });
}

function emitPressConference(roomId, eventName = "pressConferenceUpdated") {
  const session = roomStates[roomId]?.pressConference;
  io.to(roomId).emit(eventName, pressConferenceSnapshot(session));
}

function schedulePressConferenceResume(roomId, completedSessionId) {
  if (shuttingDown || pressConferenceFinishTimers.has(roomId)) return;
  const timer = setTimeout(async () => {
    pressConferenceFinishTimers.delete(roomId);
    const live = roomStates[roomId];
    if (!live?.pressConference || live.pressConference.sessionId !== completedSessionId || live.pressConference.phase !== "COMPLETED") return;
    live.pressConference = null;
    live.isPaused = false;
    await AuctionState.updateOne({ roomId }, { $set: { pressConference: null, isPaused: false, deadlineAt: null, timerStatus: "RESOLVED" } }).catch(error => console.error("Could not clear press conference:", error.message));
    io.to(roomId).emit("pressConferenceClosed", { roomId });
    if (live.auctionStarted && getActivePlayer(live)) {
      await startPlayerAuctionRound(roomId);
    } else if (live.auctionStarted) {
      franchiseExitController.finishRoomIfReady(roomId, io).catch(() => {});
    }
  }, 4500);
  pressConferenceFinishTimers.set(roomId, timer);
}

async function finishPressConference(roomId) {
  const room = roomStates[roomId];
  if (!room?.pressConference) return;
  stopPressConferenceTimer(roomId);
  if (pressConferenceStartTimers.has(roomId)) {
    clearTimeout(pressConferenceStartTimers.get(roomId));
    pressConferenceStartTimers.delete(roomId);
  }
  const completedSessionId = room.pressConference.sessionId;
  room.pressConference.phase = "COMPLETED";
  room.pressConference.completedAt = new Date().toISOString();
  await persistPressConference(roomId).catch(error => console.error("Could not persist press conference completion:", error.message));
  emitPressConference(roomId, "pressConferenceFinished");
  schedulePressConferenceResume(roomId, completedSessionId);
}

async function advancePressConference(roomId, { skipped = false } = {}) {
  const room = roomStates[roomId];
  const session = room?.pressConference;
  if (!session || session.phase !== "ACTIVE") return false;
  const franchise = session.franchises[session.franchiseIndex];
  const question = franchise?.questions?.[session.questionIndex];
  if (!franchise || !question) return false;
  const lockKey = `${roomId}:${session.sessionId}:${question.id}`;
  if (pressConferenceAdvanceLocks.has(lockKey)) return false;
  pressConferenceAdvanceLocks.add(lockKey);
  try {
    if (skipped && !franchise.skippedQuestionIds.includes(question.id)) franchise.skippedQuestionIds.push(question.id);
    if (!skipped && franchise.answers?.[question.id]) {
      session.lastAnswer = {
        teamName: franchise.teamName,
        questionText: question.text,
        answer: franchise.answers[question.id].answer,
        submittedBy: franchise.answers[question.id].submittedBy,
        submittedAt: franchise.answers[question.id].submittedAt
      };
    }
    session.questionIndex += 1;
    if (session.questionIndex >= franchise.questions.length) {
      session.franchiseIndex += 1;
      session.questionIndex = 0;
    }
    if (session.franchiseIndex >= session.franchises.length) {
      await finishPressConference(roomId);
      return true;
    }
    session.questionStartedAt = Date.now();
    session.deadlineAt = session.questionStartedAt + PRESS_QUESTION_SECONDS * 1000;
    await persistPressConference(roomId).catch(error => console.error("Could not persist press conference question:", error.message));
    emitPressConference(roomId, "pressConferenceQuestion");
    return true;
  } finally {
    pressConferenceAdvanceLocks.delete(lockKey);
  }
}

function startPressConferenceClock(roomId) {
  stopPressConferenceTimer(roomId);
  if (shuttingDown) return;
  const room = roomStates[roomId];
  if (!room?.pressConference || room.pressConference.phase !== "ACTIVE") return;
  const tick = async () => {
    const live = roomStates[roomId]?.pressConference;
    if (!live || live.phase !== "ACTIVE") return stopPressConferenceTimer(roomId);
    const remaining = Math.max(0, Math.ceil((Number(live.deadlineAt) - Date.now()) / 1000));
    io.to(roomId).emit("pressConferenceTimerTick", { sessionId: live.sessionId, deadlineAt: live.deadlineAt, timeLeft: remaining });
    if (remaining <= 0) {
      stopPressConferenceTimer(roomId);
      await advancePressConference(roomId, { skipped: true });
      if (roomStates[roomId]?.pressConference?.phase === "ACTIVE") startPressConferenceClock(roomId);
    }
  };
  tick().catch(error => console.error("Press conference timer error:", error.message));
  const interval = setInterval(() => tick().catch(error => console.error("Press conference timer error:", error.message)), 1000);
  pressConferenceIntervals.set(roomId, interval);
}

async function maybeStartPressConference(roomId, transition) {
  const room = roomStates[roomId];
  if (!room || room.pressConference?.phase === "ACTIVE") return false;
  const playerId = String(transition.playerId || "");
  const completedPlayer = (room.players || []).find(player => String(player?._id || player?.id || "") === playerId);
  const completedSet = normalizeSet(completedPlayer?.setName);
  const nextSet = normalizeSet(transition.nextPlayer?.setName);
  if (!completedSet || (nextSet && nextSet === completedSet)) return false;

  const setPlayers = (room.players || []).filter(player => normalizeSet(player?.setName) === completedSet);
  const names = setPlayers.map(player => String(player.name || player.playerName || "").trim()).filter(Boolean);
  if (!names.length) return false;
  const [sales, bidStats] = await Promise.all([
    SoldPlayer.find({ roomId, playerName: { $in: names } }).lean(),
    Bid.aggregate([
      { $match: { roomId, playerName: { $in: names } } },
      { $group: { _id: "$playerName", bidCount: { $sum: 1 }, bidderTeams: { $addToSet: "$teamName" } } }
    ])
  ]);
  const playersByName = new Map(setPlayers.map(player => [String(player.name || player.playerName || "").trim().toLowerCase(), player]));
  const bidsByName = new Map(bidStats.map(item => [String(item._id || "").trim().toLowerCase(), item]));
  const ranked = sales.map(sale => {
    const player = playersByName.get(String(sale.playerName || "").trim().toLowerCase()) || {};
    const bids = bidsByName.get(String(sale.playerName || "").trim().toLowerCase()) || {};
    return {
      ...sale,
      role: player.role || "",
      country: player.country || "",
      isOverseas: String(player.country || "").trim().toLowerCase() !== "india" && Boolean(player.country),
      bidCount: Number(bids.bidCount || 0),
      competingTeams: (bids.bidderTeams || []).length
    };
  }).sort((a, b) => Number(b.soldPrice) - Number(a.soldPrice)).slice(0, 3);
  const session = createPressConferenceSession({ roomId, setName: completedPlayer.setName, rankedSales: ranked });
  if (!session) return false;

  stopServerTimer(roomId);
  stopRTMTimer(roomId);
  cancelAIBotDecisions(roomId);
  session.phase = "PREPARING";
  room.pressConference = session;
  room.isPaused = true;
  room.deadlineAt = null;
  room.timeLeft = 0;
  await AuctionState.updateOne({ roomId }, { $set: { pressConference: session, isPaused: true, deadlineAt: null, timeLeft: 0, timerStatus: "RESOLVED" } }, { upsert: true });

  // Keep the sold-player celebration intact; the spotlight begins just after it.
  const startTimer = setTimeout(async () => {
    pressConferenceStartTimers.delete(roomId);
    const liveSession = roomStates[roomId]?.pressConference;
    if (!liveSession || liveSession.sessionId !== session.sessionId || liveSession.phase !== "PREPARING") return;
    liveSession.phase = "ACTIVE";
    liveSession.questionStartedAt = Date.now();
    liveSession.deadlineAt = liveSession.questionStartedAt + PRESS_QUESTION_SECONDS * 1000;
    await persistPressConference(roomId).catch(error => console.error("Could not activate press conference:", error.message));
    emitPressConference(roomId, "pressConferenceStarted");
    startPressConferenceClock(roomId);
  }, transition.isSold ? 4500 : 500);
  pressConferenceStartTimers.set(roomId, startTimer);
  return true;
}

async function publishAuctionAdvance(roomId, transition) {
  const room = roomStates[roomId];
  if (!room || !transition?.playerId) return false;
  if (!transitionedPlayers[roomId]) transitionedPlayers[roomId] = new Set();
  const playerId = String(transition.playerId);
  if (transitionedPlayers[roomId].has(playerId)) return false;
  cancelAIBotDecisions(roomId);

  stopServerTimer(roomId);
  stopRTMTimer(roomId);
  room.currentBid = 0;
  room.leadingTeam = "None";
  room.timerLimit = normalizeTimerLimit(room.nextTimerLimit, AUCTION_TIMER_SECONDS);
  room.timeLeft = room.timerLimit;
  room.deadlineAt = null;
  room.expiringDeadlineAt = null;
  room.isPaused = false;
  room.rtmState = null;
  room.timerStatus = "RESOLVED";
  room.soldCount = Number(transition.soldCount || 0);
  room.unsoldCount = Number(transition.unsoldCount || 0);

  try {
    await fencedResolutionWrite(session => AuctionState.updateOne({ roomId }, { $set: {
      currentBid: 0,
      leadingTeam: "None",
      timerLimit: room.timerLimit,
      nextTimerLimit: normalizeTimerLimit(room.nextTimerLimit, room.timerLimit),
      timeLeft: room.timeLeft,
      deadlineAt: null,
      timerStatus: "RESOLVED",
      isPaused: false,
      rtmState: null,
      activePlayerId: transition.nextPlayer
        ? String(transition.nextPlayer._id || transition.nextPlayer.id || "")
        : null,
      soldCount: room.soldCount,
      unsoldCount: room.unsoldCount,
      ...(transition.result ? { lastResult: transition.result } : {})
    } }, { upsert: true, ...(session ? { session } : {}) }));
  } catch (error) {
    console.error("Could not persist auction transition:", error.message);
    throw error;
  }
  transitionedPlayers[roomId].add(playerId);

  const pressConferenceStarted = await maybeStartPressConference(roomId, transition).catch(error => {
    console.error("Could not start Top 3 Franchise Spotlight:", error.message);
    return false;
  });

  if (!transition.nextPlayer && !pressConferenceStarted) {
    franchiseExitController.finishRoomIfReady(roomId, io).then(complete => {
      if (!complete) AuctionRoom.updateOne({ roomCode: roomId, auctionStatus: { $ne: "COMPLETED" } }, { $set: { auctionStatus: "EXIT_PROCESSING" } }).catch(() => {});
    }).catch(() => {});
  }

  io.to(roomId).emit("auctionAdvanced", { ...transition, roomId });
  if (transition.nextPlayer && !pressConferenceStarted) {
    const delay = transition.isSold ? 4500 : 3000;
    schedulePlayerRoundStart(
      roomId,
      String(transition.nextPlayer._id || transition.nextPlayer.id || ""),
      delay
    );
  }
  return true;
}

app.set("publishAuctionAdvance", publishAuctionAdvance);

async function recoverAuctionResolution(roomId) {
  return withRoomResolutionLease(roomId, () => recoverLeasedAuctionResolution(roomId));
}

async function recoverLeasedAuctionResolution(roomId) {
  const room = roomStates[roomId];
  if (!room) return false;

  const state = await AuctionState.findOne({ roomId })
    .select("activePlayerId timerStatus currentBid leadingTeam")
    .lean();
  if (state?.timerStatus !== "RESOLVING") return false;
  const activePlayerId = String(state.activePlayerId || "");
  const current = (room.players || []).find(player => String(player._id || player.id || "") === activePlayerId);
  if (!current) return false;
  const livePlayer = getActivePlayer(room);
  const alreadyAdvanced = String(livePlayer?._id || livePlayer?.id || "") !== activePlayerId;

  const [sale, unsold] = await Promise.all([
    SoldPlayer.findOne(auctionRecordFilter({ roomId, player: current, nameField: "playerName" })).lean(),
    UnsoldPlayer.findOne({ ...auctionRecordFilter({ roomId, player: current }), ...(room.acceleratedMode ? { recalled: true } : {}) }).lean()
  ]);

  if (sale || unsold) {
    // The database adjudication committed, but the process stopped before
    // advancing the player queue. Finish that transition exactly once.
    if (!alreadyAdvanced) await advancePlayer(roomId);
    room.currentBid = 0;
    room.leadingTeam = "None";
    room.rtmState = null;
    room.deadlineAt = null;
    room.timeLeft = 0;
    room.soldCount = await SoldPlayer.countDocuments({ roomId });
    room.unsoldCount = await UnsoldPlayer.countDocuments({ roomId, recalled: { $ne: true } });
    const nextPlayer = formatActivePlayer(getActivePlayer(room)) || null;
    await publishAuctionAdvance(roomId, {
      playerId: activePlayerId,
      nextPlayer,
      isSold: Boolean(sale),
      winningTeam: sale?.teamName || null,
      result: { playerId: activePlayerId, player: current.name, status: sale ? "SOLD" : "UNSOLD", team: sale?.teamName || "None", amount: Number(sale?.soldPrice || 0) },
      soldCount: room.soldCount,
      unsoldCount: room.unsoldCount
    });
    return true;
  }

  // No sale/unsold record exists, so the transaction never committed.
  if (alreadyAdvanced) throw new Error("Auction queue advanced without a recorded result.");
  // Re-enter the normal expiry path rather than leaving the room locked.
  await fencedResolutionWrite(session => AuctionState.updateOne(
    { roomId, activePlayerId, timerStatus: "RESOLVING" },
    { $set: { timerStatus: "EXPIRING", deadlineAt: null, timeLeft: 0 } },
    session ? { session } : {}
  ));
  room.timerStatus = "EXPIRING";
  room.deadlineAt = null;
  room.timeLeft = 0;
  await handleAuctionTimerExpiry(roomId);
  return true;
}

// Recovery is intentionally narrower than normal adjudication: it is for a
// zero-bid player whose persisted clock is no longer actionable.  The atomic
// claim makes concurrent host clicks idempotent and prevents stale callbacks
// from advancing the queue twice.
app.set("forceUnsoldRecovery", async (roomId, playerId) => {
  const result = await withRoomResolutionLease(roomId, () => forceLeasedUnsoldRecovery(roomId, playerId));
  return result || { success: false, message: "Room resolution is already in progress." };
});

async function forceLeasedUnsoldRecovery(roomId, playerId) {
  const room = roomStates[roomId];
  const current = getActivePlayer(room);
  const activePlayerId = String(current?._id || current?.id || "");
  if (!room || !room.auctionStarted || room.isPaused || room.rtmState?.active || !current || activePlayerId !== String(playerId || "")) {
    return { success: false, message: "This player is not eligible for recovery." };
  }
  if (Number(room.currentBid || 0) > 0 || String(room.leadingTeam || "None") !== "None") {
    return { success: false, message: "A valid bid exists; normal auction resolution must be used." };
  }
  const now = new Date();
  const claimed = await fencedResolutionWrite(session => AuctionState.findOneAndUpdate({
    roomId,
    activePlayerId,
    auctionStarted: true,
    isPaused: { $ne: true },
    rtmState: null,
    currentBid: 0,
    leadingTeam: "None",
    timerStatus: { $in: ["EXPIRING", "RESOLVED"] },
    $or: [{ deadlineAt: null }, { deadlineAt: { $lte: now } }]
  }, { $set: { timerStatus: "RESOLVING", deadlineAt: null, timeLeft: 0 } }, { new: true, ...(session ? { session } : {}) }));
  if (!claimed) return { success: false, message: "The auction is still active or has already advanced." };

  stopServerTimer(roomId);
  stopRTMTimer(roomId);
  cancelAIBotDecisions(roomId);
  room.timerStatus = "RESOLVING";
  room.lastUnsoldPlayerId = activePlayerId;
  room.deadlineAt = null;
  room.timeLeft = 0;

  const unsoldFilter = auctionRecordFilter({ roomId, player: current });
  await fencedResolutionWrite(async session => {
  if (!room.acceleratedMode) {
    await UnsoldPlayer.findOneAndUpdate(
      unsoldFilter,
      { $set: {
        roomId,
        name: current.name,
        role: current.role,
        country: current.country,
        basePrice: current.basePrice,
        setName: current.setName,
        ...(current.setNumber != null ? { setNumber: current.setNumber } : {}),
        ...(room.edition ? { edition: room.edition } : {}),
        ...(room.edition === "2026-mini" ? { catalogSnapshot: current } : {}),
        ...(catalogIdFor(current) != null ? { catalogId: catalogIdFor(current) } : {}),
        recalled: false
      } },
      { upsert: true, new: true, setDefaultsOnInsert: true, ...(session ? { session } : {}) }
    );
  } else {
    await UnsoldPlayer.updateOne(unsoldFilter, { $set: { recalled: true } }, session ? { session } : {});
  }
  });

  await advancePlayer(roomId);
  room.currentBid = 0;
  room.leadingTeam = "None";
  room.rtmState = null;
  room.unsoldCount = await UnsoldPlayer.countDocuments({ roomId, recalled: { $ne: true } });
  room.soldCount = await SoldPlayer.countDocuments({ roomId });
  const nextPlayer = formatActivePlayer(getActivePlayer(room)) || null;
  await publishAuctionAdvance(roomId, {
    playerId: activePlayerId,
    nextPlayer,
    isSold: false,
    result: { playerId: activePlayerId, player: current.name, status: "UNSOLD", team: "None", amount: 0 },
    forced: true,
    soldCount: room.soldCount,
    unsoldCount: room.unsoldCount
  });
  return { success: true, nextPlayer, unsoldCount: room.unsoldCount };
}

app.set("closeAuctionForFinalAnalysis", async roomId => {
  const room = roomStates[roomId];
  if (!room) throw new Error("Auction room is not loaded.");
  stopServerTimer(roomId);
  stopRTMTimer(roomId);
  cancelAIBotDecisions(roomId);
  if (!room.acceleratedMode) room.currentIndex = room.players.length;
  room.unsoldCurrentIndex = 0;
  room.acceleratedMode = false;
  room.currentBid = 0;
  room.leadingTeam = "None";
  room.rtmState = null;
  room.isPaused = false;
  room.deadlineAt = null;
  room.expiringDeadlineAt = null;
  room.auctionStarted = true;
  await AuctionState.updateOne({ roomId }, { $set: {
    currentIndex: room.currentIndex,
    unsoldCurrentIndex: 0,
    acceleratedMode: false,
    currentBid: 0,
    leadingTeam: "None",
    activePlayerId: null,
    bidOperationId: null,
    rtmState: null,
    isPaused: false,
    deadlineAt: null,
    timerStatus: "RESOLVED",
    auctionStarted: true,
    completionStage: "COMPLETED"
  } }, { upsert: true });
  io.to(roomId).emit("auctionClosureStarted", { roomId, remainingOriginal: 0 });
  return true;
});

function scheduleAIBotDecisions(roomId) {
  if (shuttingDown) return;
  const room = roomStates[roomId];
  if (!room?.auctionStarted || room.isPaused || room.rtmState?.active || !room.deadlineAt || !acceptBidRequestThroughEngine) return;
  const player = getActivePlayer(room);
  if (!player) return;
  const playerId = String(player._id || player.id || "");
  AuctionRoom.findOne({ roomCode: roomId }).select('teams edition').lean().then(async auctionRoom => {
    const botMemberships = (auctionRoom?.teams || []).filter(item => item.userType === 'AI' || item.aiBot === true);
    const states = await AIBotManager.find({ roomId, teamName: { $in: botMemberships.map(item => item.teamName) } }).lean();
    const stateByTeam = new Map(states.map(item => [item.teamName, item]));
    for (const membership of botMemberships) {
      const teamName = String(membership.teamName || '').toUpperCase();
      const key = `${roomId}:${teamName}`;
      if (aiDecisionTimers.has(key)) continue;
      const botState = stateByTeam.get(teamName);
      const strategy = botState?.strategy || membership.aiStrategy || TEAM_STRATEGIES[teamName] || 'CSK_BALANCED';
      const profile = PROFILES[strategy] || PROFILES.CSK_BALANCED;
      const stableJitter = [...teamName].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 550;
      const delay = profile.waitMs + stableJitter;
      const timer = setTimeout(async () => {
        aiDecisionTimers.delete(key);
        const liveRoom = roomStates[roomId];
        const livePlayer = liveRoom && getActivePlayer(liveRoom);
        if (!liveRoom?.auctionStarted || liveRoom.isPaused || liveRoom.rtmState?.active || !livePlayer || String(livePlayer._id || livePlayer.id || '') !== playerId || Number(liveRoom.deadlineAt) <= Date.now()) return;
        try {
          const team = await Team.findOne({ roomId, teamName }).lean();
          if (!team || team.exitStatus !== 'ACTIVE') return;
          const assessment = assessFranchise({ team, edition: auctionRoom.edition || liveRoom.edition, strategy });
          const decision = decideBid({
            team, player: livePlayer, currentBid: liveRoom.currentBid, leadingTeam: liveRoom.leadingTeam,
            minimumBid: nextBidAmount(liveRoom.currentBid, livePlayer.basePrice), profileName: strategy,
            edition: auctionRoom.edition || liveRoom.edition
          });
          const stateUpdate = {
            $set: { assessment },
            $push: { decisions: { $each: [{ playerId, shouldBid: decision.shouldBid, reason: decision.reason, bid: decision.bid || null, maximumBid: decision.maximumBid, decidedAt: new Date() }], $slice: -100 } }
          };
          if (decision.shouldBid) stateUpdate.$push.targets = { $each: [{ playerId, playerName: livePlayer.name || livePlayer.playerName, role: decision.role, priority: decision.targetPriority, score: decision.targetScore, maxBid: decision.maximumBid, decidedAt: new Date() }], $slice: -40 };
          await AIBotManager.updateOne({ roomId, teamName }, stateUpdate).catch(() => {});
          if (decision.shouldBid && acceptBidRequestThroughEngine) {
            await acceptBidRequestThroughEngine({ roomId, teamName, newBid: decision.bid, playerId }, () => {});
          }
        } catch (_error) {
          // Bot decision failures are isolated to this decision; the human auction continues.
        }
      }, delay);
      timer.unref?.();
      aiDecisionTimers.set(key, timer);
    }
  }).catch(() => {});
}

io.on("connection", (socket) => {
  const socketConnectedAt = performance.now();
  if (devPerfEnabled) {
    console.info("[PERF][socket-connect]", {
      socketId: socket.id,
      transport: socket.conn.transport.name,
      recovered: Boolean(socket.recovered)
    });
  }

  socket.on("joinRoom", async (data, callback) => {
    const roomId = String(typeof data === "string" ? data : data?.roomId || "").trim().toUpperCase();
    const teamName = String(data?.teamName || "").trim().toUpperCase();
    const managerName = String(data?.managerName || "").trim();
    const token = String(data?.sessionToken || "");
    const membership = await isValidRoomSession(roomId, teamName, managerName, token);
    if (!membership) {
      const error = { success: false, message: "This room session is invalid or expired. Rejoin using the invitation link." };
      if (typeof callback === "function") callback(error);
      socket.emit("roomJoinRejected", error);
      return;
    }
    const isHost = membership.userType === "HOST";

    socket.join(roomId);
    socket.roomId = roomId;
    socket.teamName = teamName;
    socket.isHost = isHost;
    socket.userType = membership.userType;
    socket.managerName = managerName;

    if (!roomStates[roomId]) {
      roomStates[roomId] = { 
        players: [], 
        currentIndex: 0, 
        acceleratedMode: false, 
        claimedTeams: [],
        timeLeft: AUCTION_TIMER_SECONDS,
        timerLimit: AUCTION_TIMER_SECONDS,
        nextTimerLimit: AUCTION_TIMER_SECONDS,
        isPaused: false, 
        currentBid: 0, 
        leadingTeam: "None", 
        connectedManagers: [], 
        auctionStarted: false, 
        hostOnline: false,
        soldCount: 0,    // Server-authoritative auction counters
        unsoldCount: 0,
        rtmState: null
      };
    }

    // Track individual sockets so one manager disconnecting cannot mark a
    // franchise offline while another manager from that franchise remains.
    socket.join(`${roomId}:TEAM:${teamName}`);
    roomConnections.join(roomId, teamName, membership.userType, socket.id);
    publishRoomConnections(roomId);

    // Navigating to Trades, Team HQ, or Playing XI reconnects the same room
    // session.  Never rehydrate a room that is already running: a database
    // snapshot can be a few writes behind the live deadline and used to
    // overwrite the active timer while the auction continued elsewhere.
    const liveRoomAlreadyRunning = Boolean(roomStates[roomId].auctionStarted && roomStates[roomId].players?.length);
    let playerLoadSucceeded = liveRoomAlreadyRunning;
    if (!liveRoomAlreadyRunning) {
      try {
        await loadPlayers(roomId);
        playerLoadSucceeded = true;
      const restoredRtmState = roomStates[roomId]?.rtmState;
      if (restoredRtmState?.active) {
        const restoredTimeLeft = Number(restoredRtmState.timeLeft);
        restoredRtmState.timeLeft = Number.isFinite(restoredTimeLeft)
          ? Math.max(0, Math.min(RTM_TIMER_SECONDS, Math.trunc(restoredTimeLeft)))
          : RTM_TIMER_SECONDS;
      }
      const auctionState = await AuctionState.findOne({ roomId });
      if (auctionState) {
        if (auctionState.auctionStarted) roomStates[roomId].auctionStarted = true;
        if (auctionState.timerLimit) roomStates[roomId].timerLimit = normalizeTimerLimit(auctionState.timerLimit, AUCTION_TIMER_SECONDS);
        roomStates[roomId].nextTimerLimit = normalizeTimerLimit(auctionState.nextTimerLimit, roomStates[roomId].timerLimit);
        if (Number.isFinite(Number(auctionState.timeLeft))) roomStates[roomId].timeLeft = auctionState.timeLeft;
        if (Number.isFinite(Number(auctionState.currentBid))) roomStates[roomId].currentBid = auctionState.currentBid;
        if (auctionState.leadingTeam) roomStates[roomId].leadingTeam = auctionState.leadingTeam;
        roomStates[roomId].deadlineAt = auctionState.deadlineAt ? new Date(auctionState.deadlineAt).getTime() : null;
        roomStates[roomId].thinkTimeUses = auctionState.thinkTimeUses || [];
        if (auctionState.rtmState) roomStates[roomId].rtmState = auctionState.rtmState;
        if (auctionState.pressConference) roomStates[roomId].pressConference = auctionState.pressConference;
        const activePlayer = getActivePlayer(roomStates[roomId]);
        const activePlayerId = activePlayer ? String(activePlayer._id || activePlayer.id || "") : null;
        roomStates[roomId].timerStatus = auctionState.timerStatus || "RESOLVED";
        const storedActivePlayerId = String(auctionState.activePlayerId || "");
        if (activePlayerId && storedActivePlayerId !== activePlayerId && auctionState.timerStatus !== "RESOLVING") {
          const recoveringIncompleteTransition = Boolean(
            storedActivePlayerId &&
            !roomStates[roomId].rtmState?.active &&
            !roomStates[roomId].pressConference
          );
          if (recoveringIncompleteTransition) {
            const resetLimit = normalizeTimerLimit(auctionState.nextTimerLimit, normalizeTimerLimit(auctionState.timerLimit, AUCTION_TIMER_SECONDS));
            roomStates[roomId].currentBid = 0;
            roomStates[roomId].leadingTeam = "None";
            roomStates[roomId].deadlineAt = null;
            roomStates[roomId].timeLeft = resetLimit;
            roomStates[roomId].timerStatus = "RESOLVED";
            await AuctionState.updateOne({ roomId }, { $set: {
              activePlayerId,
              currentBid: 0,
              leadingTeam: "None",
              deadlineAt: null,
              timeLeft: resetLimit,
              timerStatus: "RESOLVED"
            } });
          } else {
            await AuctionState.updateOne({ roomId }, { $set: { activePlayerId } });
          }
        }
      }
      } catch (e) {
        console.error(`[joinRoom] loadPlayers error for ${roomId}:`, e.message);
      }
    }

    const publishRoomSync = (soldCount, unsoldCount) => {
      const room = roomStates[roomId];
      if (!room) return;
      room.soldCount = soldCount;
      room.unsoldCount = unsoldCount;
      const sync = {
        auctionStarted: room.auctionStarted,
        soldCount,
        unsoldCount,
        timerLimit: normalizeTimerLimit(room.nextTimerLimit, normalizeTimerLimit(room.timerLimit, AUCTION_TIMER_SECONDS)),
        activeTimerLimit: normalizeTimerLimit(room.timerLimit, AUCTION_TIMER_SECONDS),
        timeLeft: room.deadlineAt ? secondsRemaining(room.deadlineAt, Date.now()) : room.timeLeft,
        isPaused: room.isPaused,
        deadlineAt: room.deadlineAt ? new Date(room.deadlineAt).toISOString() : null,
        serverNow: Date.now(),
        activePlayerId: (() => { const player = getActivePlayer(room); return player ? String(player._id || player.id || '') : null; })(),
        thinkTimeUsedTeams: (room.thinkTimeUses || []).filter(use => String(use.playerId) === String(getActivePlayer(room)?._id || getActivePlayer(room)?.id || '')).map(use => String(use.teamName).toUpperCase())
      };
      if (typeof callback === "function") callback(sync);
      socket.emit("timerConfig", sync);
      socket.emit("auctionCounts", { soldCount, unsoldCount });
    };

    if (playerLoadSucceeded) {
      // loadPlayers already refreshed and persisted these room-scoped counters.
      // Reuse that snapshot instead of repeating both queries and the write.
      const room = roomStates[roomId];
      publishRoomSync(Number(room?.soldCount || 0), Number(room?.unsoldCount || 0));
    } else {
      // Preserve the previous recovery path if player hydration failed.
      Promise.all([
        SoldPlayer.countDocuments({ roomId }),
        UnsoldPlayer.distinct("name", { roomId, recalled: { $ne: true } }).then(names => names.filter(Boolean).length)
      ]).then(([soldCount, unsoldCount]) => {
        publishRoomSync(soldCount, unsoldCount);
        AuctionState.updateOne({ roomId }, { $set: { soldCount, unsoldCount } }, { upsert: true }).catch(() => {});
      }).catch(err => console.error("Could not sync auction counters:", err.message));
    }

    if (roomStates[roomId].auctionStarted) {
      socket.emit("auctionStartedGlobally");
    }
    if (roomStates[roomId]?.pressConference?.phase === "PREPARING") {
      const preparing = roomStates[roomId].pressConference;
      preparing.phase = "ACTIVE";
      preparing.questionStartedAt = Date.now();
      preparing.deadlineAt = preparing.questionStartedAt + PRESS_QUESTION_SECONDS * 1000;
      await persistPressConference(roomId).catch(error => console.error("Could not recover preparing press conference:", error.message));
      emitPressConference(roomId, "pressConferenceStarted");
      startPressConferenceClock(roomId);
    } else if (["ACTIVE", "COMPLETED"].includes(roomStates[roomId]?.pressConference?.phase)) {
      socket.emit("pressConferenceSync", pressConferenceSnapshot(roomStates[roomId].pressConference));
      if (roomStates[roomId].pressConference.phase === "ACTIVE" && !pressConferenceIntervals.has(roomId)) startPressConferenceClock(roomId);
      if (roomStates[roomId].pressConference.phase === "COMPLETED") schedulePressConferenceResume(roomId, roomStates[roomId].pressConference.sessionId);
    }

    if (roomStates[roomId]?.rtmState?.active) {
      const activeRtmState = roomStates[roomId].rtmState;
      const committedRtmSale = await SoldPlayer.findOne(
        auctionRecordFilter({ roomId, player: activeRtmState.player, nameField: "playerName" })
      ).lean();

      if (committedRtmSale) {
        // The RTM transaction committed before a process restart, but its
        // queue transition did not. Do not show the same RTM modal again.
        roomStates[roomId].rtmState = null;
        roomStates[roomId].isPaused = false;
        roomStates[roomId].timerStatus = "RESOLVING";
        await AuctionState.updateOne({ roomId }, {
          $set: { rtmState: null, isPaused: false, timerStatus: "RESOLVING" }
        });
        await recoverAuctionResolution(roomId);
      } else {
        if (activeRtmState.resolving) {
          // The process stopped before the sale transaction committed.
          // Re-open the same decision instead of leaving resolving=true forever.
          activeRtmState.resolving = false;
          activeRtmState.timeLeft = RTM_TIMER_SECONDS;
          roomStates[roomId].timerStatus = "RTM";
          roomStates[roomId].isPaused = true;
          await AuctionState.updateOne({ roomId }, {
            $set: {
              "rtmState.resolving": false,
              "rtmState.timeLeft": RTM_TIMER_SECONDS,
              timerStatus: "RTM",
              isPaused: true
            }
          });
        }
        if (!activeRtmIntervals[roomId]) {
          runRTMTimer(roomId, activeRtmState.sessionId);
        }
        socket.emit("rtmOpportunity", {
          roomId,
          active: true,
          sessionId: activeRtmState.sessionId,
          phase: activeRtmState.phase,
          player: activeRtmState.player,
          rtmTeam: activeRtmState.rtmTeam,
          highestBidder: activeRtmState.highestBidder,
          highestBid: activeRtmState.currentBid,
          originalHighestBid: activeRtmState.originalHighestBid,
          counterBid: activeRtmState.counterBid,
          counterBidAmount: activeRtmState.currentBid,
          timeLeft: activeRtmState.timeLeft,
          rtmCardsRemaining: activeRtmState.rtmCardsRemaining
        });
      }
    }

    if (roomStates[roomId]?.timerStatus === "RESOLVING" && !roomStates[roomId]?.rtmState?.active) {
      await recoverAuctionResolution(roomId).catch(error => console.error(`[joinRoom] Resolution recovery failed for ${roomId}:`, error.message));
    } else if (
      roomStates[roomId].players.length > 0 &&
      getActivePlayer(roomStates[roomId]) &&
      roomStates[roomId].auctionStarted &&
      !roomStates[roomId].isPaused &&
      (!roomStates[roomId].rtmState || !roomStates[roomId].rtmState.active) &&
      !activeIntervals[roomId]
    ) {
      if (roomStates[roomId].timerStatus === "RESOLVING") {
        await recoverAuctionResolution(roomId).catch(error => {
          console.error(`[joinRoom] Could not recover pending auction resolution for ${roomId}:`, error.message);
        });
      } else if (roomStates[roomId].timerStatus === "EXPIRING" && !roomStates[roomId].deadlineAt) {
        handleAuctionTimerExpiry(roomId);
      } else {
        startServerTimer(roomId, true);
      }
    }
  });

  socket.on("triggerRTM", async (data, callback) => {
    const { roomId, teamName } = data || {};
    const room = roomStates[roomId];
    if (!room) {
      const err = { success: false, message: "Room not found." };
      if (typeof callback === "function") callback(err);
      return;
    }
    if (socket.roomId !== roomId || socket.teamName !== String(teamName || '').trim().toUpperCase()) {
      const err = { success: false, message: "This room session cannot act for the selected franchise." };
      if (typeof callback === "function") callback(err);
      return;
    }
    if (room.rtmState && room.rtmState.active) {
      const res = { success: true, message: "RTM already active." };
      if (typeof callback === "function") callback(res);
      return;
    }
    if (room.timerStatus === "RESOLVING") {
      const err = { success: false, message: "This player is already being sold or passed. RTM can no longer be activated." };
      if (typeof callback === "function") callback(err);
      return;
    }
    if (!canActivateRtm(room.timeLeft, room.deadlineAt, Date.now())) {
      const err = { success: false, message: "RTM can only activate after the server countdown reaches zero." };
      if (typeof callback === "function") callback(err);
      return;
    }
    if (!room.currentBid || room.currentBid <= 0 || !room.leadingTeam || room.leadingTeam === "None") {
      const err = { success: false, message: "Cannot exercise RTM before a bid is placed." };
      if (typeof callback === "function") callback(err);
      return;
    }
    const player = getActivePlayer(room);
    if (!player) {
      const err = { success: false, message: "No active player." };
      if (typeof callback === "function") callback(err);
      return;
    }
    const eligibility = await checkRTMEligibility(roomId, player, room.leadingTeam, room.currentBid);
    if (!eligibility || !eligibility.eligible) {
      const err = { success: false, message: eligibility?.reason || "Player not eligible for RTM." };
      if (typeof callback === "function") callback(err);
      return;
    }
    const isRtmTeam = socket.teamName === String(eligibility.rtmTeam || "").trim().toUpperCase();
    if (!isRtmTeam) {
      const err = { success: false, message: `Only the ${eligibility.rtmTeam} manager can exercise RTM.` };
      if (typeof callback === "function") callback(err);
      return;
    }
    console.log(`[RTM] User triggered RTM for ${eligibility.rtmTeam} on ${player.name} in room ${roomId}.`);
    stopServerTimer(roomId);
    try {
      await startRTMOpportunity(roomId, eligibility, player);
      if (typeof callback === "function") callback({ success: true, eligibility });
    } catch (error) {
      if (typeof callback === "function") callback({ success: false, message: "Could not save the RTM opportunity. Please retry." });
    }
  });

  socket.on("submitRTMDecision", async (data, callback) => {
    const { roomId, decision, teamName, managerName, sessionId } = data || {};
    const room = roomStates[roomId];
    if (!room || !room.rtmState || !room.rtmState.active || (sessionId && room.rtmState.sessionId !== sessionId)) {
      const errRes = { success: false, message: "No active RTM opportunity in this room." };
      if (typeof callback === "function") callback(errRes);
      return;
    }
    if (socket.roomId !== roomId || socket.teamName !== String(teamName || '').trim().toUpperCase()) {
      const errRes = { success: false, message: "This room session cannot decide for the selected franchise." };
      if (typeof callback === "function") callback(errRes);
      return;
    }

    const isRtmTeam = socket.teamName === String(room.rtmState.rtmTeam || "").trim().toUpperCase();
    if (!isRtmTeam) {
      const errRes = { success: false, message: `Only the ${room.rtmState.rtmTeam} manager can submit RTM decision.` };
      if (typeof callback === "function") callback(errRes);
      return;
    }

    if (room.rtmState.phase !== "RTM_PENDING") {
      const errRes = { success: false, message: "Use the counter-bid or final-decision action for the active RTM phase." };
      if (typeof callback === "function") callback(errRes);
      return;
    }
    const outcome = await handleRTMInitialDecision(roomId, decision, managerName || socket.teamName, false, sessionId);
    if (typeof callback === "function") callback(outcome);
  });

  socket.on("submitRTMCounterBid", async (data, callback) => {
    const { roomId, counterBidAmount, noIncrease, teamName, managerName, sessionId } = data || {};
    const room = roomStates[roomId];
    if (!room || !room.rtmState || !room.rtmState.active || room.rtmState.phase !== "RTM_COUNTER_BID_PENDING" || (sessionId && room.rtmState.sessionId !== sessionId)) {
      const errRes = { success: false, message: "No active counter-bid window in this room." };
      if (typeof callback === "function") callback(errRes);
      return;
    }
    if (socket.roomId !== roomId || socket.teamName !== String(teamName || '').trim().toUpperCase()) {
      const errRes = { success: false, message: "This room session cannot submit the selected team's counter-bid." };
      if (typeof callback === "function") callback(errRes);
      return;
    }

    const isHighestBidder = socket.teamName === String(room.rtmState.highestBidder || "").trim().toUpperCase();
    if (!isHighestBidder) {
      const errRes = { success: false, message: `Only the ${room.rtmState.highestBidder} manager can submit counter-bid.` };
      if (typeof callback === "function") callback(errRes);
      return;
    }

    try {
      const outcome = await handleRTMCounterBidSubmission(
        roomId,
        counterBidAmount,
        noIncrease === true,
        socket.teamName,
        false,
        sessionId
      );
      if (typeof callback === "function") callback(outcome);
    } catch (error) {
      console.error(`[RTM] Counter-bid submission failed in room ${roomId}:`, error);
      if (typeof callback === "function") {
        callback({ success: false, message: error.message || "Counter-bid submission failed." });
      }
    }
  });

  socket.on("submitRTMFinalDecision", async (data, callback) => {
    const { roomId, decision, teamName, managerName, sessionId } = data || {};
    const room = roomStates[roomId];
    if (!room || !room.rtmState || !room.rtmState.active || room.rtmState.phase !== "RTM_FINAL_DECISION_PENDING" || (sessionId && room.rtmState.sessionId !== sessionId)) {
      const errRes = { success: false, message: "No active final RTM decision in this room." };
      if (typeof callback === "function") callback(errRes);
      return;
    }
    if (socket.roomId !== roomId || socket.teamName !== String(teamName || '').trim().toUpperCase()) {
      const errRes = { success: false, message: "This room session cannot decide for the selected franchise." };
      if (typeof callback === "function") callback(errRes);
      return;
    }
    if (!["MATCH", "DECLINE"].includes(String(decision || "").trim().toUpperCase())) {
      const errRes = { success: false, message: "Choose MATCH or DECLINE." };
      if (typeof callback === "function") callback(errRes);
      return;
    }

    const isRtmTeam = socket.teamName === String(room.rtmState.rtmTeam || "").trim().toUpperCase();
    if (!isRtmTeam) {
      const errRes = { success: false, message: `Only the ${room.rtmState.rtmTeam} manager can make the final RTM decision.` };
      if (typeof callback === "function") callback(errRes);
      return;
    }

    const outcome = await resolveRTMDecision(roomId, String(decision).trim().toUpperCase(), "MANUAL", managerName || socket.teamName, sessionId);
    if (typeof callback === "function") callback(outcome);
  });

  socket.on("hostStartedAuction", async (rawRoomId, callback) => {
    const roomId = String(rawRoomId || "").trim().toUpperCase();
    const respond = payload => { if (typeof callback === "function") callback(payload); };
    if (!socket.isHost || socket.roomId !== roomId) {
      respond({ success: false, error: "Only the authenticated room host can start the auction." });
      return;
    }
    const existingRoom = roomStates[roomId];
    if (existingRoom?.auctionStarted) {
      // Duplicate start events must never replace a live deadline.
      if (!existingRoom.isPaused && !existingRoom.rtmState?.active && !activeIntervals[roomId] && existingRoom.deadlineAt) {
        startServerTimer(roomId, true);
      }
      respond({ success: true, alreadyStarted: true });
      return;
    }
    try {
      await loadPlayers(roomId);
    } catch (err) {
      console.error(`[hostStartedAuction] Error loading players for room ${roomId}:`, err);
      respond({ success: false, error: err.message || "Could not load the auction queue." });
      return;
    }

    if (!roomStates[roomId] || !getActivePlayer(roomStates[roomId])) {
      respond({ success: false, error: "The auction queue has no current player." });
      return;
    }

    // Serialize the bot-fill/start boundary on the room document: whichever
    // write wins first determines the complete set of managers for this auction.
    await AuctionRoom.updateOne({ roomCode: roomId }, { $set: { aiAssignmentsLocked: true, auctionStatus: "IN_PROGRESS" } });

    // Publish the first player before starting its clock.  Previously the
    // countdown began while the host was still navigating through
    // "Preparing Arena", so the client could first render an already-expired
    // zero-bid player and immediately adjudicate it as UNSOLD.
    const firstPlayer = getActivePlayer(roomStates[roomId]);
    roomStates[roomId].auctionStarted = true;
    roomStates[roomId].isPaused = true;
    roomStates[roomId].awaitingInitialArena = true;
    roomStates[roomId].currentBid = 0;
    roomStates[roomId].leadingTeam = "None";
    roomStates[roomId].deadlineAt = null;
    roomStates[roomId].timeLeft = normalizeTimerLimit(roomStates[roomId].timerLimit, AUCTION_TIMER_SECONDS);
    await AuctionState.updateOne({ roomId }, { $set: {
      auctionStarted: true,
      isPaused: true,
      timerStatus: "RESOLVED",
      deadlineAt: null,
      currentBid: 0,
      leadingTeam: "None",
      timeLeft: roomStates[roomId].timeLeft,
      activePlayerId: String(firstPlayer?._id || firstPlayer?.id || "")
    } }, { upsert: true });
    respond({ success: true });
    io.to(roomId).emit("auctionStartedGlobally");
    io.to(roomId).emit("initialArenaPrepared", { roomId, playerId: String(firstPlayer?._id || firstPlayer?.id || "") });
  });

  socket.on("arenaReady", async (data = {}, callback) => {
    const roomId = String(data.roomId || '').trim().toUpperCase();
    const room = roomStates[roomId];
    const respond = payload => { if (typeof callback === 'function') callback(payload); };
    if (!room || socket.roomId !== roomId || !room.awaitingInitialArena) return respond({ success: false, message: 'Arena is already active or unavailable.' });
    const player = getActivePlayer(room);
    if (!player || String(player._id || player.id || '') !== String(data.playerId || '')) return respond({ success: false, message: 'The prepared player changed.' });
    room.awaitingInitialArena = false;
    room.isPaused = false;
    await startPlayerAuctionRound(roomId);
    io.to(roomId).emit("initialArenaStarted", { roomId, playerId: String(player._id || player.id || '') });
    respond({ success: true });
  });

  const handleBidMade = async (data = {}, callback, trustedBot = false) => {
    const bidReceivedAt = performance.now();
    const bidReceivedAtEpochMs = Date.now();
    const bidPerfId = `bid-${++bidPerfSequence}`;
    const roomId = String(data.roomId || "").trim().toUpperCase();
    const teamName = String(data.teamName || "").trim().toUpperCase();
    const newBid = Number(data.newBid);
    const room = roomStates[roomId];
    const perf = { mongoTeamReadMs: null, mongoAuctionStateUpdateMs: null };
    const reportAck = (success) => {
      if (!devPerfEnabled) return;
      console.info("[PERF][bid-server-ack]", {
        bidPerfId,
        bidReceivedAtEpochMs,
        roomId,
        teamName,
        newBid,
        success,
        serverAckDispatchMs: Number((performance.now() - bidReceivedAt).toFixed(2)),
        ...perf
      });
    };
    const reject = message => {
      const result = { success: false, message };
      if (typeof callback === "function") callback(result);
      reportAck(false);
      if (!trustedBot) socket.emit("bidRejected", result);
    };
    if (!room || (!trustedBot && (socket.roomId !== roomId || socket.teamName !== teamName))) return reject("Join this franchise room before bidding.");
    if (trustedBot) {
      const membership = await AuctionRoom.findOne({ roomCode: roomId, teams: { $elemMatch: { teamName, userType: 'AI', aiBot: true } } }).select('_id').lean();
      if (!membership) return reject("This franchise does not have an active AI manager.");
    }
    if (devPerfEnabled) {
      console.debug("[PERF][bid-received]", { bidPerfId, bidReceivedAtEpochMs, roomId, teamName, newBid });
    }
    const persisted = await AuctionState.findOne({ roomId }).lean();
    if (!persisted?.auctionStarted || persisted.isPaused || persisted.rtmState?.active || persisted.timerStatus !== "ACTIVE") {
      return reject("Bidding is closed right now.");
    }
    if (persisted.leadingTeam === teamName) return reject("Another franchise must place the next bid.");
    let player = (room.players || []).find(p => String(p._id || p.id || "") === String(persisted.activePlayerId || ""));
    if (!player && Boolean(room.acceleratedMode) !== Boolean(persisted.acceleratedMode)) {
      room.players = [];
      await loadPlayers(roomId);
      player = (room.players || []).find(p => String(p._id || p.id || "") === String(persisted.activePlayerId || ""));
    }
    if (!player) return reject("No active auction player is available.");
    const playerId = String(player._id || player.id || "");
    if (data.playerId && String(data.playerId) !== playerId) return reject("The active player changed. Refresh the auction and try again.");
    if (!persisted.deadlineAt || new Date(persisted.deadlineAt).getTime() <= Date.now()) return reject("The bidding window is not open for this player.");
    if (!isValidBidAmount(newBid, persisted.currentBid, player.basePrice)) {
      return reject(`Next valid bid is ₹${(nextBidAmount(persisted.currentBid, player.basePrice) / 10000000).toFixed(2)} Cr.`);
    }
    const expected = captureBidState(roomId, persisted, playerId);
    const overseas = nationality(player);
    if (overseas === null) return reject("Player nationality must be verified before bidding.");
    const playerIsIndian = !overseas;
    const mongoTeamReadStartedAt = performance.now();
    let team;
    try {
      team = await require("./models/Team").findOneAndUpdate(
        {
          roomId, teamName, exitStatus: "ACTIVE", purse: { $gte: newBid },
          $expr: { $lt: [{ $size: { $ifNull: ["$squad", []] } }, { $ifNull: ["$maxSquadSize", 25] }] },
          ...(playerIsIndian || !trustedBot ? {} : { $or: [{ overseasCount: { $lt: 8 } }, { overseasCount: { $in: [null] } }] })
        },
        { $inc: { bidRevision: 1 } },
        { new: true }
      ).lean();
    } finally {
      perf.mongoTeamReadMs = Number((performance.now() - mongoTeamReadStartedAt).toFixed(2));
    }
    if (!team) return reject("This franchise is frozen, full, out of overseas places, or the bid exceeds its remaining purse.");
    if (newBid > Number(team.purse || 0)) return reject("Bid exceeds this team's remaining purse.");
    const timerLimit = normalizeTimerLimit(persisted.nextTimerLimit, normalizeTimerLimit(persisted.timerLimit, AUCTION_TIMER_SECONDS));
    const deadlineAt = new Date(Date.now() + timerLimit * 1000);
    const operationId = require("crypto").randomUUID();
    const mongoUpdateStartedAt = performance.now();
    const result = await acceptBidWithHistory(AuctionState, Bid, expected, {
      newBid,
      teamName,
      timerLimit,
      deadlineAt,
      operationId
    }, player.basePrice, player.name || player.playerName, () => mongoose.startSession());
    perf.mongoAuctionStateUpdateMs = Number((performance.now() - mongoUpdateStartedAt).toFixed(2));
    if (!result.accepted) {
      return reject(result.nextBid == null ? "The auction state changed. Please sync and retry." :
        `The auction state changed. Next valid bid is ₹${(result.nextBid / 10000000).toFixed(2)} Cr.`);
    }
    room.currentIndex = result.state.currentIndex;
    room.unsoldCurrentIndex = result.state.unsoldCurrentIndex;
    room.acceleratedMode = result.state.acceleratedMode;
    room.isPaused = false;
    room.rtmState = null;
    room.timerStatus = "ACTIVE";
    room.nextTimerLimit = result.state.nextTimerLimit;
    room.currentBid = newBid;
    room.leadingTeam = teamName;
    room.timerLimit = timerLimit;
    room.timeLeft = room.timerLimit;
    room.deadlineAt = deadlineAt.getTime();
    room.expiringDeadlineAt = null;
    const broadcastStartedAt = performance.now();
    io.to(roomId).emit("updateAuction", {
      newBid,
      teamName,
      timeLeft: room.timeLeft,
      timerLimit: room.timerLimit,
      deadlineAt: new Date(room.deadlineAt).toISOString(),
      serverNow: Date.now(),
      isAIBid: trustedBot
    });
    if (trustedBot) io.to(roomId).emit("aiBotBidUpdate", { roomId, teamName, playerId, newBid, deadlineAt: new Date(room.deadlineAt).toISOString() });
    // updateAuction now carries the immediate timer reset; the timer emits its
    // normal subsequent ticks and only emits here if its computed value differs.
    const timerBroadcasts = startServerTimer(roomId, false) || 0;
    scheduleAIBotDecisions(roomId);
    await clearCompletedBidOperation(AuctionState, roomId, operationId).catch(error => {
      console.error("Could not clear committed bid marker:", error.message);
    });
    if (devPerfEnabled) {
      console.info("[PERF][bid-broadcast]", {
        bidPerfId,
        bidReceivedAtEpochMs,
        roomId,
        teamName,
        serverBroadcastDispatchMs: Number((performance.now() - broadcastStartedAt).toFixed(2)),
        fromServerReceiveToBroadcastMs: Number((performance.now() - bidReceivedAt).toFixed(2)),
        roomEventsEmitted: 1 + timerBroadcasts,
        ...perf
      });
    }
    if (typeof callback === "function") callback({ success: true, newBid, teamName });
    reportAck(true);
  };
  socket.on("bidMade", (data = {}, callback) => handleBidMade(data, callback, false).catch(() => {
    if (typeof callback === 'function') callback({ success: false, message: 'The bid could not be processed. Please retry.' });
  }));
  acceptBidRequestThroughEngine = (data, callback) => handleBidMade(data, callback, true);

  socket.on("requestThinkTime", async (data = {}, callback) => {
    const respond = payload => { if (typeof callback === 'function') callback(payload); };
    try {
    const roomId = String(data.roomId || '').trim().toUpperCase();
    const teamName = String(data.teamName || '').trim().toUpperCase();
    const playerId = String(data.playerId || '');
    const room = roomStates[roomId];
    if (!room || socket.roomId !== roomId || socket.teamName !== teamName || socket.userType !== 'MANAGER') {
      return respond({ success: false, message: 'Only an authenticated human franchise manager can request Think Time.' });
    }
    const player = getActivePlayer(room);
    if (!player || String(player._id || player.id || '') !== playerId) return respond({ success: false, message: 'The active player changed.' });
    if (!room.auctionStarted || room.isPaused || room.rtmState?.active) return respond({ success: false, message: 'Think Time is unavailable in this auction state.' });
    const team = await Team.findOne({ roomId, teamName }).select('exitStatus').lean();
    if (!team || team.exitStatus !== 'ACTIVE') return respond({ success: false, message: 'This franchise is frozen or unavailable.' });
    const now = new Date();
    const extended = await extendThinkTime(AuctionState, { roomId, playerId }, teamName, now);
    if (!extended) return respond({ success: false, message: 'Think Time was already used, the timer expired, or the player is no longer active.' });
    if (String(getActivePlayer(room)?._id || getActivePlayer(room)?.id || '') !== playerId) return respond({ success: false, message: 'The active player changed before the extension could be applied.' });
    room.deadlineAt = new Date(extended.deadlineAt).getTime();
    room.timeLeft = secondsRemaining(room.deadlineAt, Date.now());
    room.expiringDeadlineAt = null;
    room.thinkTimeUses = extended.thinkTimeUses || [];
    startServerTimer(roomId, false);
    const event = {
      roomId, teamName, playerId,
      deadlineAt: new Date(room.deadlineAt).toISOString(),
      timeLeft: room.timeLeft,
      thinkTimeUsedTeams: [...new Set(room.thinkTimeUses.filter(use => String(use.playerId) === playerId).map(use => String(use.teamName).toUpperCase()))]
    };
    io.to(roomId).emit('thinkTimeExtended', event);
    io.to(roomId).emit('timerTick', { timeLeft: room.timeLeft, timerLimit: room.timerLimit, isPaused: false, currentBid: room.currentBid, leadingTeam: room.leadingTeam, deadlineAt: event.deadlineAt, serverNow: Date.now() });
    respond({ success: true, deadlineAt: event.deadlineAt, timeLeft: room.timeLeft });
    } catch (_error) {
      respond({ success: false, message: 'Think Time could not be applied. The auction timer will continue normally.' });
    }
  });

  socket.on("togglePauseRoom", ({ roomId, pauseState } = {}) => {
    roomId = String(roomId || "").trim().toUpperCase();
    if (!socket.isHost || socket.roomId !== roomId) return;
    const room = roomStates[roomId];
    if (room) {
      if (pauseState) {
        cancelAIBotDecisions(roomId);
        if (room.deadlineAt) room.timeLeft = secondsRemaining(room.deadlineAt, Date.now());
        room.deadlineAt = null;
        room.isPaused = true;
        AuctionState.updateOne({ roomId }, { $set: { isPaused: true, timeLeft: room.timeLeft, deadlineAt: null } }, { upsert: true }).catch(() => {});
      } else {
        room.isPaused = false;
        room.deadlineAt = Date.now() + Math.max(0, Number(room.timeLeft) || 0) * 1000;
        AuctionState.updateOne({ roomId }, { $set: { isPaused: false, deadlineAt: new Date(room.deadlineAt) } }, { upsert: true }).catch(() => {});
      }
      io.to(roomId).emit("pauseStateChanged", {
        isPaused: room.isPaused,
        timeLeft: room.timeLeft,
        deadlineAt: room.deadlineAt ? new Date(room.deadlineAt).toISOString() : null,
        serverNow: Date.now()
      });
      if (!pauseState) {
        startServerTimer(roomId, true);
        scheduleAIBotDecisions(roomId);
      } else {
        stopServerTimer(roomId);
      }
    }
  });

  socket.on("setTimerLimit", async (data = {}, callback) => {
    const roomId = String(data.roomId || "").trim().toUpperCase();
    const room = roomStates[roomId];
    const respond = payload => { if (typeof callback === "function") callback(payload); };
    if (!room || socket.roomId !== roomId || !socket.isHost) {
      respond({ success: false, message: "Only the authenticated room host can change the timer setting." });
      return;
    }
    const nextTimerLimit = configureNextTimer(room, data.limit);
    if (!nextTimerLimit) {
      respond({ success: false, message: "Timer duration must be 5, 6, or 10 seconds." });
      return;
    }
    try {
      await AuctionState.updateOne({ roomId }, { $set: { nextTimerLimit } }, { upsert: true });
      const sync = {
        timerLimit: nextTimerLimit,
        activeTimerLimit: normalizeTimerLimit(room.timerLimit, AUCTION_TIMER_SECONDS),
        timeLeft: room.deadlineAt ? secondsRemaining(room.deadlineAt, Date.now()) : room.timeLeft,
        deadlineAt: room.deadlineAt ? new Date(room.deadlineAt).toISOString() : null,
        serverNow: Date.now(),
        isPaused: room.isPaused
      };
      io.to(roomId).emit("timerConfig", sync);
      respond({ success: true, ...sync });
    } catch (error) {
      respond({ success: false, message: "Could not save the timer preference." });
    }
  });

  socket.on("triggerBanner", (data = {}) => {
    const { roomId } = data;
    if (socket.roomId !== String(roomId || "").trim().toUpperCase()) return;
    const room = roomId && roomStates[roomId];
    if (!room) return;

    // Banner relays carry identity, chat and UI sync only. Timer settings use
    // the separate host-validated setTimerLimit event and never reset a deadline.
    // Sold notifications are authoritative backend events. Never relay a
    // client-supplied sale claim as a confirmed purchase.
    const { soldInfo: _untrustedSoldInfo, ...safeBannerData } = data;
    io.to(roomId).emit("showBanner", safeBannerData);
  });

  // Player adjudication is performed only by the authenticated /sold and
  // /unsold routes. The legacy playerSold socket event bypassed that flow and
  // could publish a second, stale auction transition.
  socket.on("requestPressConferenceSync", (data = {}) => {
    const roomId = String(data.roomId || "").trim().toUpperCase();
    if (!roomId || socket.roomId !== roomId) return;
    const session = roomStates[roomId]?.pressConference;
    if (["ACTIVE", "COMPLETED"].includes(session?.phase)) socket.emit("pressConferenceSync", pressConferenceSnapshot(session));
  });

  socket.on("submitPressConferenceAnswer", async (data = {}, callback) => {
    const respond = payload => { if (typeof callback === "function") callback(payload); };
    const roomId = String(data.roomId || "").trim().toUpperCase();
    const room = roomStates[roomId];
    const session = room?.pressConference;
    if (!room || socket.roomId !== roomId || !session || session.phase !== "ACTIVE") return respond({ success: false, message: "There is no active franchise interview." });
    const franchise = session.franchises?.[session.franchiseIndex];
    const question = franchise?.questions?.[session.questionIndex];
    if (!franchise || !question || String(socket.teamName || "").toUpperCase() !== franchise.teamName) return respond({ success: false, message: "Only the franchise currently being interviewed can submit its answer." });
    if (String(data.sessionId || "") !== session.sessionId || String(data.questionId || "") !== question.id) return respond({ success: false, message: "This question has already moved on." });
    if (Date.now() >= Number(session.deadlineAt)) {
      await advancePressConference(roomId, { skipped: true });
      if (roomStates[roomId]?.pressConference?.phase === "ACTIVE") startPressConferenceClock(roomId);
      return respond({ success: false, message: "Time is up. Moving to the next question." });
    }
    if (franchise.answers?.[question.id]) return respond({ success: false, message: "Your franchise has already submitted its official answer." });
    const choice = String(data.choice || "").trim();
    const otherText = String(data.otherText || "").trim().slice(0, 500);
    const answer = choice === "Other" ? otherText : choice;
    const validChoice = choice === "Other" || question.options.includes(choice);
    if (!validChoice || !answer) return respond({ success: false, message: "Choose an answer or enter your Other response." });
    franchise.answers[question.id] = { answer, submittedBy: socket.managerName || "Franchise manager", submittedAt: new Date().toISOString() };
    await persistPressConference(roomId).catch(error => console.error("Could not save press conference answer:", error.message));
    emitPressConference(roomId, "pressConferenceAnswer");
    respond({ success: true });
    stopPressConferenceTimer(roomId);
    await advancePressConference(roomId);
    if (roomStates[roomId]?.pressConference?.phase === "ACTIVE") startPressConferenceClock(roomId);
  });

  socket.on("disconnect", (reason) => {
    const { roomId, teamName } = socket;
    if (roomId && teamName) {
      roomConnections.leave(roomId, teamName, socket.id);
      publishRoomConnections(roomId);
    }
    if (devPerfEnabled) {
      console.info("[PERF][socket-disconnect]", {
        socketId: socket.id,
        reason,
        connectionDurationMs: Number((performance.now() - socketConnectedAt).toFixed(2))
      });
    }
  });
});

app.use("/api", auctionRoutes);
app.use("/api/auction", auctionRoutes);
app.use("/api/lobby", lobbyRoutes);
app.use("/api/data", dataRoutes);
app.use("/api/teams", teamRoutes);
app.use("/api/players", playerRoutes);
app.use("/api/report", reportRoutes);
app.use("/api/trades", tradeRoutes);
app.use("/api/franchise-exits", franchiseExitRoutes);
app.use('/api/analysis', analysisRoutes);
app.use('/api/ratings', ratingRoutes);

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});
app.get("/ready", async (_req, res) => {
  const ready = !shuttingDown && await databaseReady(mongoose.connection, 1500, true);
  res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "unavailable" });
});

const publicPath = path.join(__dirname, "../client/public");
if (require("fs").existsSync(publicPath)) {
  app.use(express.static(publicPath));
  app.use("/logos", express.static(path.join(publicPath, "logos")));
}

const distPath = path.join(__dirname, "../client/dist");

app.use(express.static(distPath));

app.use((req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(distPath, "index.html"));
});

async function restoreAuctionRuntimes(filter = { auctionStarted: true }) {
  const states = await AuctionState.find({
    completionStage: { $ne: "COMPLETED" },
    ...filter
  }).select("roomId").lean();
  if (!states.length) return;
  const candidateIds = states.map(s => s.roomId).filter(Boolean);
  const existingRooms = await AuctionRoom.find({ roomCode: { $in: candidateIds } })
    .select("roomCode")
    .lean();
  const validRoomIds = new Set(existingRooms.map(r => r.roomCode));

  for (const candidate of states) {
    if (shuttingDown) return;
    const roomId = candidate.roomId;
    if (!validRoomIds.has(roomId)) continue;
    await withRoomResolutionLease(roomId, async () => {
    const state = await AuctionState.findOne({ ...filter, roomId }).lean();
    if (!state) return;
    try {
      const existing = roomStates[roomId];
      if (existing && Boolean(existing.acceleratedMode) !== Boolean(state.acceleratedMode)) existing.players = [];
      await loadPlayers(roomId);
      const room = roomStates[roomId];
      Object.assign(room, {
        currentBid: Number(state.currentBid || 0), leadingTeam: state.leadingTeam || "None",
        deadlineAt: state.deadlineAt ? new Date(state.deadlineAt).getTime() : null,
        timeLeft: Number(state.timeLeft || 0), timerStatus: state.timerStatus || "RESOLVED",
        thinkTimeUses: state.thinkTimeUses || [], rtmState: state.rtmState || null,
        pressConference: state.pressConference || null
      });
      if (state.bidOperationId) await clearCompletedBidOperation(AuctionState, roomId, state.bidOperationId);
      if (room.pressConference?.phase === "ACTIVE") startPressConferenceClock(roomId);
      else if (room.pressConference?.phase === "COMPLETED") schedulePressConferenceResume(roomId, room.pressConference.sessionId);
      else if (room.pressConference?.phase === "PREPARING") {
        room.pressConference.phase = "ACTIVE";
        room.pressConference.questionStartedAt = Date.now();
        room.pressConference.deadlineAt = Date.now() + PRESS_QUESTION_SECONDS * 1000;
        await persistPressConference(roomId);
        startPressConferenceClock(roomId);
      } else if (room.rtmState?.active) {
        const sale = await SoldPlayer.findOne(auctionRecordFilter({ roomId, player: room.rtmState.player, nameField: "playerName" })).lean();
        if (sale) {
          room.rtmState = null;
          room.isPaused = false;
          room.timerStatus = "RESOLVING";
          await AuctionState.updateOne({ roomId }, { $set: { rtmState: null, isPaused: false, timerStatus: "RESOLVING" } });
          await recoverAuctionResolution(roomId);
        } else {
          if (room.rtmState.resolving) {
            room.rtmState.resolving = false;
            room.rtmState.timeLeft = RTM_TIMER_SECONDS;
            room.rtmState.deadlineAt = Date.now() + RTM_TIMER_SECONDS * 1000;
            await AuctionState.updateOne({ roomId }, { $set: {
              "rtmState.resolving": false, "rtmState.timeLeft": RTM_TIMER_SECONDS,
              "rtmState.deadlineAt": room.rtmState.deadlineAt
            } });
          }
          runRTMTimer(roomId, room.rtmState.sessionId);
        }
      } else if (room.timerStatus === "RESOLVING") await recoverAuctionResolution(roomId);
      else if (!room.isPaused && getActivePlayer(room)) {
        if (room.timerStatus === "EXPIRING") await handleAuctionTimerExpiry(roomId);
        else if (room.deadlineAt && room.deadlineAt <= Date.now()) await handleAuctionTimerExpiry(roomId);
        else if (room.deadlineAt) startServerTimer(roomId, true);
        else await startPlayerAuctionRound(roomId);
      }
    } catch (error) {
      console.error(`[Auction] Could not restore room ${roomId}:`, error.message);
    }
    });
  }
}

function startAuctionRecoverySweep() {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const now = Date.now();
      await restoreAuctionRuntimes({
        auctionStarted: true,
        $or: [
          { timerStatus: "ACTIVE", isPaused: { $ne: true }, deadlineAt: { $lte: new Date(now) } },
          { timerStatus: "EXPIRING", updatedAt: { $lte: new Date(now - 5000) } },
          { timerStatus: "RESOLVING", updatedAt: { $lte: new Date(now - 30000) } }
        ]
      });
    } catch (error) { console.error("[Auction] Recovery sweep failed:", error.message); }
    finally { running = false; }
  }, 5000);
  timer.unref?.();
  return () => clearInterval(timer);
}

function stopLocalJobs() {
  stopSnapshotPublisher();
  stopRecoverySweep();
  for (const roomId of Object.keys(activeIntervals)) stopServerTimer(roomId);
  for (const roomId of Object.keys(activeRtmIntervals)) stopRTMTimer(roomId);
  for (const timer of aiDecisionTimers.values()) clearTimeout(timer);
  for (const timer of expiryRetryTimers.values()) clearTimeout(timer);
  for (const timer of roundStartTimers.values()) clearTimeout(timer);
  for (const timer of pressConferenceIntervals.values()) clearInterval(timer);
  for (const timer of pressConferenceStartTimers.values()) clearTimeout(timer);
  for (const timer of pressConferenceFinishTimers.values()) clearTimeout(timer);
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  stopAcceptingResolutions();
  franchiseExitController.stopBackgroundJobs();
  logEvent("shutdown.started", { signal });
  stopLocalJobs();
  const deadline = setTimeout(() => {
    logEvent("shutdown.timeout");
    process.exit(1);
  }, 35000);
  try {
    const closed = new Promise(resolve => io.close(resolve));
    await Promise.all([closed, drainResolutions(), franchiseExitController.drainBackgroundJobs()]);
    stopLocalJobs();
    await mongoose.disconnect();
    clearTimeout(deadline);
    logEvent("shutdown.completed");
  } catch (error) {
    clearTimeout(deadline);
    logEvent("shutdown.failed", { errorName: error.name });
    process.exitCode = 1;
  }
}

process.once("SIGTERM", () => { shutdown("SIGTERM"); });
process.once("SIGINT", () => { shutdown("SIGINT"); });

console.log("Connecting to MongoDB...");
mongoose
  .connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000, monitorCommands: devPerfEnabled })
  .then(async () => {
    console.log("✅ MongoDB connected successfully.");
    const adapterMode = await configureSocketDistribution(io, mongoose.connection);
    console.log(`[Socket.IO] Distribution adapter: ${adapterMode}`);
    franchiseExitController.recoverPendingExits(io).catch(() => {});
    if (devPerfEnabled) {
      const mongoClient = mongoose.connection.getClient();
      mongoClient.on("commandSucceeded", event => {
        if (!/^(find|update|insert|delete|aggregate|count|distinct|findAndModify|replace)$/i.test(event.commandName)) return;
        const key = `${event.databaseName}.${event.commandName}`;
        let sample = mongoCommandSamples.get(key);
        if (!sample) {
          sample = { database: event.databaseName, command: event.commandName, durations: [] };
          mongoCommandSamples.set(key, sample);
        }
        if (sample.durations.length < 500) sample.durations.push(Number(event.duration) || 0);
      });
      mongoClient.on("commandFailed", event => {
        console.warn("[PERF][mongo-command-failed]", {
          database: event.databaseName,
          command: event.commandName,
          durationMs: Number((event.duration || 0).toFixed(2)),
          errorName: event.failure?.name || "MongoCommandError"
        });
      });
    }
    if (shuttingDown) return;
    stopRecoverySweep = startAuctionRecoverySweep();
    stopSnapshotPublisher = startAuctionSnapshotPublisher(io, formatActivePlayer);
    server.listen(process.env.PORT || 5000, "0.0.0.0", () => {
      console.log(`🚀 Master Authoritative Server active on port ${process.env.PORT || 5000}`);
    });
    restoreAuctionRuntimes().catch((err) => {
      console.error("[Auction] Background runtime restore failed:", err?.message || err);
    });
  })
  .catch((err) => {
    console.error("❌ Server startup failed:", err?.name || "StartupError");
    process.exitCode = 1;
    mongoose.disconnect().catch(() => {});
  });
