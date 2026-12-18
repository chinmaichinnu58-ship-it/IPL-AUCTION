const AuctionRoom = require("../models/AuctionRoom");
const AuctionState = require("../models/AuctionState");
const Team = require("../models/Team");
const SoldPlayer = require("../models/SoldPlayer");
const UnsoldPlayer = require("../models/UnsoldPlayer");
const { roomStates, getActivePlayer, loadPlayers, activateUnsoldRound } = require("./auction.controller");
const exitController = require("./franchiseExit.controller");
const { clearCompletedBidOperation } = require("../services/bidAcceptance");

const normalizeRoom = value => String(value || "").trim().toUpperCase();
const normalizeTeam = value => String(value || "").trim().toUpperCase();

function squadCounts(team) {
  const squad = team.squad || [];
  const overseas = squad.filter(player => typeof player.isOverseas === "boolean"
    ? player.isOverseas : String(player.country || "").trim().toLowerCase() !== "india").length;
  return {
    teamName: team.teamName,
    squadSize: squad.length,
    purse: Number(team.purse || 0),
    minimumNeeded: Math.max(0, 18 - squad.length),
    maximumAdditional: Math.max(0, 25 - squad.length),
    overseasCount: overseas,
    complete: squad.length >= 18 && squad.length <= 25,
    exitStatus: team.exitStatus || "ACTIVE"
  };
}

async function loadSummary(roomId) {
  const [room, state, teams, soldCount, pool] = await Promise.all([
    AuctionRoom.findOne({ roomCode: roomId }).lean(),
    AuctionState.findOne({ roomId }).lean(),
    Team.find({ roomId }).select("teamName purse squad exitStatus").lean(),
    SoldPlayer.countDocuments({ roomId }),
    UnsoldPlayer.find({ roomId, recalled: { $ne: true } }).select("name role country basePrice setName setNumber catalogId catalogSnapshot").lean()
  ]);
  if (!room || !state) return null;
  const originalCount = state.catalogQueue?.length || state.playerQueue?.length || 0;
  const processedCount = Math.min(originalCount, Number(state.currentIndex || 0));
  const totalAvailable = await UnsoldPlayer.distinct("name", { roomId, recalled: { $ne: true } });
  return {
    roomId,
    edition: room.edition || (room.auctionType === "mini" ? "2026-mini" : "2025-mega"),
    auctionStatus: room.auctionStatus,
    completionStage: state.completionStage || "NONE",
    originalCount,
    processedCount,
    remainingOriginal: Math.max(0, originalCount - Number(state.currentIndex || 0)),
    soldCount,
    unsoldCount: totalAvailable.filter(Boolean).length,
    franchises: teams.map(squadCounts),
    incompleteTeams: teams.map(squadCounts).filter(team => team.squadSize < 18),
    unsoldPool: pool.map(player => ({
      playerId: String(player._id), name: player.name, role: player.role, country: player.country,
      basePrice: player.basePrice, setName: player.setName, setNumber: player.setNumber,
      catalogId: player.catalogId, photoUrl: player.catalogSnapshot?.photoUrl || null
    }))
  };
}

async function safeToClose(roomId, live, state) {
  const hasActiveBid = Number(live?.currentBid || 0) > 0 || Number(state?.currentBid || 0) > 0
    || [live?.leadingTeam, state?.leadingTeam].some(team => team && normalizeTeam(team) !== "NONE");
  const hasRtm = Boolean(live?.rtmState?.active || state?.rtmState?.active);
  const deadline = state?.deadlineAt ? new Date(state.deadlineAt).getTime() : 0;
  const timerActive = !state?.isPaused && (state?.timerStatus === "ACTIVE" || state?.timerStatus === "EXPIRING" || deadline > Date.now());
  if (hasActiveBid || hasRtm || timerActive || state?.timerStatus === "RESOLVING") return false;
  // Older rooms may retain a receipt for an already committed bid. Clear only
  // the observed receipt, so a concurrent bid's marker cannot be removed.
  if (state?.bidOperationId) {
    if (!await clearCompletedBidOperation(AuctionState, roomId, state.bidOperationId)) return false;
    state.bidOperationId = null;
  }
  return true;
}

exports.safeToClose = safeToClose;

exports.getCompletion = async (req, res) => {
  const roomId = normalizeRoom(req.params.roomId);
  const summary = await loadSummary(roomId);
  if (!summary) return res.status(404).json({ success: false, message: "Auction room was not found." });
  const [state, liveState] = await Promise.all([
    AuctionState.findOne({ roomId }).select("isPaused timerStatus deadlineAt bidOperationId activePlayerId currentBid leadingTeam rtmState").lean(),
    Promise.resolve(roomStates[roomId])
  ]);
  summary.isPaused = Boolean(state?.isPaused);
  summary.transactionPending = Boolean(!state?.isPaused && ["ACTIVE", "EXPIRING", "RESOLVING", "RTM"].includes(state?.timerStatus));
  summary.hasActivePlayer = Boolean(liveState && getActivePlayer(liveState));
  summary.currentBid = Number(liveState?.currentBid || 0);
  summary.canOpenUnsold = summary.remainingOriginal === 0 && summary.unsoldCount > 0;
  summary.canFinishAuction = summary.franchises.length > 0 && summary.franchises.every(team => team.complete);
  return res.json(summary);
};

exports.pauseUnsoldCompletion = async (req, res) => {
  const roomId = normalizeRoom(req.params.roomId);
  const state = await AuctionState.findOne({ roomId });
  if (!state || state.completionStage !== "UNSOLD_OPEN") return res.status(409).json({ success: false, message: "There is no active unsold completion round to pause." });
  const pause = req.app.get("pauseUnsoldCompletion");
  if (!pause) return res.status(503).json({ success: false, message: "Pause service is unavailable." });
  await pause(roomId);
  return res.json({ success: true, completionStage: "UNSOLD_PAUSED" });
};

exports.resumeUnsoldCompletion = async (req, res) => {
  const roomId = normalizeRoom(req.params.roomId);
  const state = await AuctionState.findOne({ roomId });
  if (!state || state.completionStage !== "UNSOLD_PAUSED") return res.status(409).json({ success: false, message: "There is no paused unsold completion round to resume." });
  const resume = req.app.get("resumeUnsoldCompletion");
  if (!resume) return res.status(503).json({ success: false, message: "Resume service is unavailable." });
  await resume(roomId);
  return res.json({ success: true, completionStage: "UNSOLD_OPEN" });
};

exports.openUnsoldCompletion = async (req, res) => {
  try {
    const roomId = normalizeRoom(req.params.roomId);
    await loadPlayers(roomId);
    const room = roomStates[roomId];
    const state = await AuctionState.findOne({ roomId });
    if (!room || !state) return res.status(404).json({ success: false, message: "Auction room was not found." });
    if (!await safeToClose(roomId, room, state)) return res.status(409).json({ success: false, message: "Resolve the current bid, RTM decision or timer before opening completion." });
    const mainQueueExhausted = !room.acceleratedMode && Number(room.currentIndex || 0) >= room.players.length;
    const currentCompletionExhausted = room.acceleratedMode && Number(room.unsoldCurrentIndex || 0) >= room.players.length;
    if (!mainQueueExhausted && !currentCompletionExhausted && state.completionStage !== "UNSOLD_FINISHED") {
      return res.status(409).json({ success: false, message: "The original auction queue must finish before unsold completion opens." });
    }
    const opened = await activateUnsoldRound(roomId);
    if (!opened) return res.status(409).json({ success: false, message: "The room has no remaining eligible unsold players." });
    room.isPaused = false;
    await AuctionState.updateOne({ roomId }, { $set: { completionStage: "UNSOLD_OPEN", isPaused: false, auctionStarted: true } });
    await AuctionRoom.updateOne({ roomCode: roomId }, { $set: { auctionStatus: "IN_PROGRESS" } });
    req.app.get("io")?.to(roomId).emit("unsoldCompletionOpened", { roomId, unsoldCount: room.players.length });
    await req.app.get("startPlayerAuctionRound")?.(roomId);
    return res.json({ success: true, completionStage: "UNSOLD_OPEN", unsoldCount: room.players.length });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || "Could not open unsold completion." });
  }
};

exports.finishUnsoldCompletion = async (req, res) => {
  try {
    const roomId = normalizeRoom(req.params.roomId);
    const room = roomStates[roomId];
    const state = await AuctionState.findOne({ roomId });
    if (!room || !state) return res.status(404).json({ success: false, message: "Auction room was not found." });
    if (state.completionStage !== "UNSOLD_OPEN" && state.completionStage !== "UNSOLD_PAUSED") return res.status(409).json({ success: false, message: "There is no open completion round." });
    if (!await safeToClose(roomId, room, state)) return res.status(409).json({ success: false, message: "Pause the round and resolve any active bid or RTM decision before closing it." });
    room.acceleratedMode = false;
    room.isPaused = true;
    room.unsoldCurrentIndex = room.players.length;
    await AuctionState.updateOne({ roomId }, { $set: { acceleratedMode: false, unsoldCurrentIndex: room.unsoldCurrentIndex, isPaused: true, completionStage: "UNSOLD_FINISHED", deadlineAt: null, timerStatus: "RESOLVED", activePlayerId: null } });
    req.app.get("io")?.to(roomId).emit("unsoldCompletionFinished", { roomId });
    return res.json({ success: true, completionStage: "UNSOLD_FINISHED" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || "Could not finish completion." });
  }
};

exports.finishAuction = async (req, res) => {
  try {
    const roomId = normalizeRoom(req.params.roomId);
    const [summary, state] = await Promise.all([loadSummary(roomId), AuctionState.findOne({ roomId })]);
    const room = roomStates[roomId];
    if (!summary || !state || !room) return res.status(404).json({ success: false, message: "Auction room was not found." });
    const incomplete = summary.franchises.filter(team => team.squadSize < 18);
    const oversized = summary.franchises.filter(team => team.squadSize > 25);
    if (incomplete.length || oversized.length) return res.status(409).json({
      success: false,
      code: "SQUADS_NOT_FINAL",
      message: incomplete.length ? `Auction closure is blocked: ${incomplete.map(team => `${team.teamName} (${team.squadSize}/18)`).join(", ")} need more players.` : "Auction closure is blocked because a franchise exceeds 25 players.",
      incompleteTeams: incomplete.map(team => team.teamName),
      franchises: summary.franchises
    });
    if (!await safeToClose(roomId, room, state)) return res.status(409).json({ success: false, code: "AUCTION_OPERATION_ACTIVE", message: "Resolve the active timer, bid, RTM decision or sale before final closure." });
    const close = req.app.get("closeAuctionForFinalAnalysis");
    if (!close) return res.status(503).json({ success: false, message: "Auction closure service is unavailable." });
    await close(roomId);
    await AuctionRoom.updateOne({ roomCode: roomId }, { $set: { auctionStatus: "EXIT_PROCESSING" } });
    const teams = await Team.find({ roomId }).select("teamName exitStatus").lean();
    const started = [];
    for (const team of teams) {
      if (["EXITED", "AUTO_COMPLETED", "HOST_COMPLETED"].includes(team.exitStatus)) continue;
      if (team.exitStatus === "EXIT_PENDING") { started.push(team.teamName); continue; }
      await exitController.beginExitInternal({ roomId, teamName: team.teamName, trigger: "HOST", actor: "HOST", io: req.app.get("io") });
      started.push(team.teamName);
    }
    const updated = await loadSummary(roomId);
    return res.json({ success: true, status: "EXIT_PROCESSING", teamsQueued: started, remainingOriginal: updated?.remainingOriginal || 0 });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || "Could not finish the auction." });
  }
};
