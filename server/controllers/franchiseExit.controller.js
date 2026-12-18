const crypto = require("crypto");
const { createBackgroundJobs } = require("../services/backgroundJobs");
const exitJobs = createBackgroundJobs();
const AuctionRoom = require("../models/AuctionRoom");
const FranchiseExit = require("../models/FranchiseExit");
const Team = require("../models/Team");
const AuctionState = require("../models/AuctionState");
const PlayerStats = require("../models/PlayerStats");
const CareerStats = require("../models/CareerStats");
const { roomStates, getActivePlayer } = require("./auction.controller");
const { resolveEdition } = require("../services/auctionEdition");
const { createSquadSnapshot, requestAnalysis, validateCombination, stablePlayerId, legacyPlayerId, exitTriggerFor } = require("../services/franchiseAnalysis");
const { officialProfile } = require("../services/playerProfile");
const { nationality } = require("../services/squadIdentity");
const { withRetainedProfiles } = require("../services/retainedPlayerProfile");

const MAX_RETRIES = 8;
const retryDelayMs = attempt => Math.min(6 * 60 * 60 * 1000, 10_000 * (2 ** Math.max(0, attempt - 1)));
const normalizeTeam = value => String(value || "").trim().toUpperCase();
const publicStatuses = new Set(["EXITED", "AUTO_COMPLETED", "HOST_COMPLETED"]);
const socketIO = req => req.app.get("io");
const customAnalysisHash = selection => crypto.createHash("sha256").update(JSON.stringify({ ratingVersion: "xi-v2-stats", ...selection })).digest("hex");

function emit(io, roomId, event, payload) {
  io?.to(roomId).emit(event, { roomId, ...payload });
}

function infoFor(team, edition) {
  return withRetainedProfiles(team).map(raw => {
    const player = raw.toObject ? raw.toObject() : raw;
    const profile = officialProfile(player, edition) || player;
    const role = profile.primaryRole || profile.role || player.role || null;
    return {
      playerId: stablePlayerId(player, edition, team.roomId),
      legacyPlayerId: legacyPlayerId(player, edition, team.roomId),
      name: player.playerName || player.name,
      photoUrl: player.photoUrl || null,
      role,
      primaryRole: role,
      secondaryRole: profile.secondaryRole || null,
      country: player.country || profile.country || null,
      countryCode: profile.countryCode || null,
      isWicketkeeper: typeof profile.isWicketkeeper === "boolean" ? profile.isWicketkeeper : /keeper|wicket|\bWK\b/i.test(String(role || "")),
      isOverseas: nationality({ country: player.country || profile.country, isOverseas: player.isOverseas ?? profile.isOverseas }),
      battingStyle: profile.battingStyle || null,
      bowlingStyle: profile.bowlingStyle || null,
      classificationSource: profile.classificationSource || player.classificationSource || null,
      age: player.age == null ? null : Number(player.age),
      cappedStatus: player.cappedStatus || null,
      testCaps: player.testCaps == null ? null : Number(player.testCaps),
      odiCaps: player.odiCaps == null ? null : Number(player.odiCaps),
      t20Caps: player.t20Caps == null ? null : Number(player.t20Caps),
      ipl2025Matches: player.ipl2025Matches == null ? null : Number(player.ipl2025Matches),
      price: player.price == null ? null : Number(player.price)
    };
  });
}

async function finishRoomIfReady(roomId, io) {
  const [room, teams, exits, auctionState] = await Promise.all([
    AuctionRoom.findOne({ roomCode: roomId }).lean(),
    Team.find({ roomId }).select("teamName exitStatus").lean(),
    FranchiseExit.find({ roomId }).select("teamName status").lean(),
    AuctionState.findOne({ roomId }).select("currentIndex unsoldCurrentIndex acceleratedMode playerQueue catalogQueue unsoldPlayerIds auctionStarted").lean()
  ]);
  if (!room || !teams.length || teams.length !== (room.teams || []).length) return false;
  const exitByTeam = new Map(exits.map(item => [item.teamName, item.status]));
  if (teams.some(team => !publicStatuses.has(exitByTeam.get(team.teamName) || team.exitStatus))) return false;
  const live = roomStates[roomId];
  const noActivePlayer = live ? !getActivePlayer(live) : Boolean(auctionState && (
    auctionState.acceleratedMode
      ? Number(auctionState.unsoldCurrentIndex || 0) >= Number(auctionState.unsoldPlayerIds?.length || 0)
      : Number(auctionState.currentIndex || 0) >= Number(auctionState.playerQueue?.length || auctionState.catalogQueue?.length || 0)
  ));
  const isComplete = noActivePlayer && Boolean(auctionState?.auctionStarted || live?.auctionStarted);
  if (!isComplete) return false;
  if (room.auctionStatus !== "COMPLETED") {
    await AuctionRoom.updateOne({ roomCode: roomId }, { $set: { auctionStatus: "COMPLETED", completedAt: new Date() } });
    emit(io, roomId, "auctionRoomCompleted", { status: "COMPLETED" });
  }
  return true;
}

async function processAttempt(roomId, teamName, attemptId, io) {
  const exit = await FranchiseExit.findOne({ roomId, teamName, attemptId, status: "EXIT_PENDING" });
  if (!exit) return;
  const durableTeam = await Team.findOne({ roomId, teamName, exitAttemptId: attemptId }).select("exitStatus exitAnalysis").lean();
  if (durableTeam && publicStatuses.has(durableTeam.exitStatus) && durableTeam.exitAnalysis) {
    await FranchiseExit.updateOne(
      { _id: exit._id, status: "EXIT_PENDING", attemptId },
      { $set: { status: durableTeam.exitStatus, analysis: durableTeam.exitAnalysis, provider: durableTeam.exitAnalysis.provider || null, model: durableTeam.exitAnalysis.model || null, nextRetryAt: null, completedAt: new Date(), lastErrorCode: null } }
    );
    emit(io, roomId, "franchiseAnalysisCompleted", { teamName, status: durableTeam.exitStatus, squadStrength: durableTeam.exitAnalysis.weightedScore });
    emit(io, roomId, "squadRatingPublished", { teamName, squadStrength: durableTeam.exitAnalysis.weightedScore, categoryScores: durableTeam.exitAnalysis.categoryScores });
    emit(io, roomId, "franchiseRankingUpdated", { teamName, squadStrength: durableTeam.exitAnalysis.weightedScore });
    await finishRoomIfReady(roomId, io).catch(() => {});
    return;
  }
  const delay = exit.nextRetryAt ? new Date(exit.nextRetryAt).getTime() - Date.now() : 0;
  if (delay > 0) {
    exitJobs.schedule(() => processAttempt(roomId, teamName, attemptId, io), delay);
    return;
  }
  if (exit.attemptCount >= MAX_RETRIES) return;
  const claimed = await FranchiseExit.findOneAndUpdate(
    { _id: exit._id, status: "EXIT_PENDING", attemptCount: exit.attemptCount, $or: [{ nextRetryAt: null }, { nextRetryAt: { $lte: new Date() } }] },
    { $inc: { attemptCount: 1 }, $set: { nextRetryAt: null, lastErrorCode: null } },
    { new: true }
  );
  if (!claimed) return;
  emit(io, roomId, "aiAnalysisPending", { teamName, attemptId, attempt: claimed.attemptCount });
  try {
    const analysis = await requestAnalysis(claimed.squadSnapshot, null);
    const completedAt = new Date();
    const finalizedStatus = claimed.trigger === "AUTO_25" ? "AUTO_COMPLETED" : claimed.trigger === "HOST" ? "HOST_COMPLETED" : "EXITED";
    const version = {
      version: 1,
      source: "AI_RECOMMENDATION",
      playingXI: analysis.playingXI,
      impactPlayerId: analysis.impactPlayerId,
      impactReplacesPlayerId: analysis.impactReplacesPlayerId,
      categoryScores: analysis.categoryScores,
      weightedScore: analysis.weightedScore,
      analysisHash: crypto.createHash("sha256").update(JSON.stringify({ playingXI: analysis.playingXI, impactPlayerId: analysis.impactPlayerId, impactReplacesPlayerId: analysis.impactReplacesPlayerId })).digest("hex"),
      createdAt: completedAt,
      createdBy: "AI"
    };
    const teamWrite = await Team.updateOne(
      { roomId, teamName, exitAttemptId: attemptId, exitStatus: "EXIT_PENDING" },
      { $set: {
        exitStatus: finalizedStatus,
        exitAnalysis: analysis,
        squadStrength: analysis.weightedScore,
        customLineup: {
          playingXI: analysis.playingXI,
          impactPlayerId: analysis.impactPlayerId,
          impactReplacesPlayerId: analysis.impactReplacesPlayerId,
          categoryScores: analysis.categoryScores,
          weightedScore: analysis.weightedScore,
          analysisHash: version.analysisHash
        },
        customLineupAnalysis: analysis,
        lineupVersions: [version]
      }, $push: { exitAudit: { action: "ANALYSIS_COMPLETED", attemptId, at: completedAt, actor: "SYSTEM", status: finalizedStatus } } }
    );
    if (!teamWrite.matchedCount) {
      const existingTeam = await Team.findOne({ roomId, teamName, exitAttemptId: attemptId }).select("exitStatus exitAnalysis").lean();
      if (!existingTeam || existingTeam.exitStatus !== finalizedStatus || !existingTeam.exitAnalysis) return;
    }
    const updatedExit = await FranchiseExit.findOneAndUpdate(
      { _id: claimed._id, status: "EXIT_PENDING", attemptId },
      { $set: { status: finalizedStatus, analysis, provider: analysis.provider, model: analysis.model, nextRetryAt: null, completedAt, lastErrorCode: null } },
      { new: true }
    );
    if (!updatedExit) return;
    emit(io, roomId, "franchiseAnalysisCompleted", { teamName, status: finalizedStatus, squadStrength: analysis.weightedScore });
    emit(io, roomId, "squadRatingPublished", { teamName, squadStrength: analysis.weightedScore, categoryScores: analysis.categoryScores });
    emit(io, roomId, "franchiseRankingUpdated", { teamName, squadStrength: analysis.weightedScore });
    await finishRoomIfReady(roomId, io).catch(() => {});
  } catch (error) {
    const retryAt = claimed.attemptCount < MAX_RETRIES ? new Date(Date.now() + retryDelayMs(claimed.attemptCount)) : null;
    await FranchiseExit.updateOne(
      { _id: claimed._id, status: "EXIT_PENDING", attemptId },
      { $set: { lastErrorCode: String(error.code || "ANALYSIS_FAILED").slice(0, 80), nextRetryAt: retryAt } }
    );
    emit(io, roomId, "aiAnalysisRetrying", { teamName, attemptId, attempt: claimed.attemptCount, retryAt });
    if (retryAt) {
      exitJobs.schedule(() => processAttempt(roomId, teamName, attemptId, io), retryAt.getTime() - Date.now());
    }
  }
}

async function beginExit({ roomId, teamName, trigger, actor, io }) {
  const team = await Team.findOne({ roomId, teamName });
  if (!team) throw Object.assign(new Error("Franchise not found in this room."), { statusCode: 404 });
  if (team.exitStatus !== "ACTIVE") {
    let current = await FranchiseExit.findOne({ roomId, teamName }).lean();
    if (!current && team.exitStatus === "EXIT_PENDING" && team.exitSnapshot && team.exitAttemptId) {
      current = await FranchiseExit.findOneAndUpdate(
        { roomId, teamName },
        { $setOnInsert: {
          roomId, edition: team.edition || "2025-mega", teamName,
          attemptId: team.exitAttemptId, status: "EXIT_PENDING", trigger: team.exitTrigger || "MANAGER",
          squadVersion: team.exitSnapshot.version || 1, squadSnapshot: team.exitSnapshot.players || [],
          audit: [{ action: "EXIT_RECOVERED", actor: "SYSTEM", at: new Date() }]
        } },
        { upsert: true, new: true }
      ).lean();
      exitJobs.run(() => processAttempt(roomId, teamName, team.exitAttemptId, io)).catch(() => {});
    }
    if (current) return { exit: current, alreadyStarted: true };
    throw Object.assign(new Error("This franchise has already started its exit process."), { statusCode: 409 });
  }
  const count = (team.squad || []).length;
  const resolvedTrigger = exitTriggerFor(count, trigger === "HOST");
  if (trigger === "AUTO_25" && resolvedTrigger !== "AUTO_25") throw Object.assign(new Error("Automatic exit starts only when the squad reaches 25 players."), { statusCode: 400 });
  trigger = resolvedTrigger;
  const activeRoom = roomStates[roomId];
  if (activeRoom?.leadingTeam && normalizeTeam(activeRoom.leadingTeam) === teamName && Number(activeRoom.currentBid || 0) > 0) {
    throw Object.assign(new Error("This franchise is currently leading a bid. Complete that sale before beginning exit."), { statusCode: 409 });
  }
  if (activeRoom?.rtmState?.active && normalizeTeam(activeRoom.rtmState.rtmTeam) === teamName) {
    throw Object.assign(new Error("This franchise has an active RTM decision. Complete it before beginning exit."), { statusCode: 409 });
  }
  const snapshot = createSquadSnapshot(team, 1);
  const attemptId = crypto.randomUUID();
  const now = new Date();
  const updated = await Team.findOneAndUpdate(
    { _id: team._id, exitStatus: "ACTIVE", bidRevision: team.bidRevision || 0 },
    { $set: { exitStatus: "EXIT_PENDING", exitAttemptId: attemptId, exitTrigger: trigger, exitSnapshot: snapshot }, $push: { exitAudit: { action: "EXIT_STARTED", trigger, attemptId, actor, at: now, playerCount: count } } },
    { new: true }
  );
  if (!updated) {
    const existing = await FranchiseExit.findOne({ roomId, teamName }).lean();
    if (existing) return { exit: existing, alreadyStarted: true };
    throw Object.assign(new Error("Franchise state changed; retry the exit request."), { statusCode: 409 });
  }
  const exit = await FranchiseExit.findOneAndUpdate(
    { roomId, teamName },
    { $setOnInsert: {
      roomId,
      edition: team.edition || "2025-mega",
      teamName,
      attemptId,
      status: "EXIT_PENDING",
      trigger,
      squadVersion: snapshot.version,
      squadSnapshot: snapshot.players,
      attemptCount: 0,
      nextRetryAt: null,
      audit: [{ action: "EXIT_STARTED", actor, trigger, at: now, playerCount: count }]
    } },
    { upsert: true, new: true }
  );
  emit(io, roomId, "franchiseExitStarted", { teamName, status: "EXIT_PENDING", trigger, attemptId, playerCount: count });
  emit(io, roomId, "aiAnalysisPending", { teamName, attemptId, attempt: 0 });
  exitJobs.run(() => processAttempt(roomId, teamName, attemptId, io)).catch(() => {});
  return { exit, alreadyStarted: false };
}

function handleError(res, error) {
  return res.status(error.statusCode || (error.code === "AI_DISABLED" || error.code === "AI_BILLING_NOT_CONFIRMED" ? 503 : 400)).json({ success: false, code: error.code || "REQUEST_FAILED", message: error.message });
}

exports.beginExit = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || "").trim().toUpperCase();
    const teamName = normalizeTeam(req.params.teamName);
    const membership = req.roomMembership;
    const isHost = membership?.userType === "HOST";
    if (!isHost && membership?.teamName !== teamName) return res.status(403).json({ success: false, message: "Only the franchise manager or host can begin this exit." });
    if (isHost && req.body.confirmHostCompletion !== true) return res.status(400).json({ success: false, message: "Confirm host completion before continuing." });
    const trigger = isHost ? "HOST" : "MANAGER";
    const result = await beginExit({ roomId, teamName, trigger, actor: membership.managerName, io: socketIO(req) });
    return res.status(result.alreadyStarted ? 200 : 202).json({ success: true, status: result.exit.status || "EXIT_PENDING", attemptId: result.exit.attemptId, alreadyStarted: result.alreadyStarted });
  } catch (error) { return handleError(res, error); }
};

exports.retryExit = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || "").trim().toUpperCase();
    const teamName = normalizeTeam(req.params.teamName);
    const membership = req.roomMembership;
    if (membership?.userType !== "HOST" && membership?.teamName !== teamName) return res.status(403).json({ success: false, message: "Only the franchise manager or host can retry this analysis." });
    const exit = await FranchiseExit.findOne({ roomId, teamName, status: "EXIT_PENDING" });
    if (!exit) return res.status(409).json({ success: false, message: "There is no pending exit to retry." });
    if (exit.nextRetryAt && exit.nextRetryAt > new Date()) return res.status(429).json({ success: false, message: "The controlled retry delay has not elapsed.", retryAt: exit.nextRetryAt });
    if (exit.attemptCount >= MAX_RETRIES) await FranchiseExit.updateOne({ _id: exit._id }, { $set: { attemptCount: 0, nextRetryAt: null } });
    exitJobs.run(() => processAttempt(roomId, teamName, exit.attemptId, socketIO(req))).catch(() => {});
    return res.status(202).json({ success: true, status: "EXIT_PENDING", attemptId: exit.attemptId });
  } catch (error) { return handleError(res, error); }
};

exports.getDashboard = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || "").trim().toUpperCase();
    const [room, teams, exits] = await Promise.all([
      AuctionRoom.findOne({ roomCode: roomId }).lean(),
      Team.find({ roomId }).lean(),
      FranchiseExit.find({ roomId }).lean()
    ]);
    if (!room) return res.status(404).json({ success: false, message: "Auction room not found." });
    const edition = resolveEdition(room);
    const playerNames = [...new Set(teams.flatMap(team => (team.squad || []).map(player => player.playerName || player.name).filter(Boolean)))];
    const [legacyStats, careerStats] = playerNames.length ? await Promise.all([
      PlayerStats.find({ playerName: { $in: playerNames } }).lean(),
      CareerStats.find({ playerName: { $in: playerNames } }).lean()
    ]) : [[], []];
    const normalizePlayer = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const statsByName = new Map();
    for (const stats of legacyStats) statsByName.set(normalizePlayer(stats.playerName), { ...(statsByName.get(normalizePlayer(stats.playerName)) || {}), ...stats });
    for (const stats of careerStats) statsByName.set(normalizePlayer(stats.playerName), { ...(statsByName.get(normalizePlayer(stats.playerName)) || {}), ...stats });
    const exitByTeam = new Map(exits.map(exit => [exit.teamName, exit]));
    const records = teams.map(team => {
      const exit = exitByTeam.get(team.teamName);
      const completed = Boolean(exit && publicStatuses.has(exit.status) && exit.analysis);
      const info = infoFor(team, edition);
      const idToName = new Map(info.map(player => [player.playerId, player.name]));
      const enrichedInfo = info.map(player => ({ ...player, stats: statsByName.get(normalizePlayer(player.name)) || null }));
      const byName = new Map(enrichedInfo.map(player => [normalizePlayer(player.name), player]));
      const analysis = completed ? exit.analysis : null;
      const custom = team.customLineup || null;
      const locked = Number.isInteger(team.lockedLineupVersion);
      const customAnalysisMatches = Boolean(custom && team.customLineupAnalysis
        && custom.analysisHash === customAnalysisHash({
          playingXI: custom.playingXI || [],
          impactPlayerId: custom.impactPlayerId || "",
          impactReplacesPlayerId: custom.impactReplacesPlayerId || ""
        })
        && JSON.stringify(team.customLineupAnalysis.playingXI || []) === JSON.stringify(custom.playingXI || [])
        && String(team.customLineupAnalysis.impactPlayerId || "") === String(custom.impactPlayerId || "")
        && String(team.customLineupAnalysis.impactReplacesPlayerId || "") === String(custom.impactReplacesPlayerId || ""));
      const customAnalysisVersion = customAnalysisMatches
        ? (team.lineupVersions || []).find(version => version.analysisHash && version.analysisHash === custom.analysisHash)?.version || null
        : null;
      return {
        teamName: team.teamName,
        edition,
        purse: team.purse,
        rtmCardsRemaining: team.rtmCardsRemaining,
        status: completed ? exit.status : team.exitStatus || exit?.status || "ACTIVE",
        squadSize: enrichedInfo.length,
        squad: enrichedInfo,
        matchDayXI: (team.battingOrder?.length ? team.battingOrder : team.playingXI || []).map(name => byName.get(normalizePlayer(name))).filter(Boolean),
        matchDayRating: team.matchDayAnalysis?.weightedScore ?? null,
        squadStrength: completed ? analysis.weightedScore : null,
        categoryScores: completed ? analysis.categoryScores : null,
        aiRecommendation: completed ? {
          playingXI: analysis.playingXI.map(id => ({ playerId: id, name: idToName.get(id) || null })),
          impactPlayer: { playerId: analysis.impactPlayerId, name: idToName.get(analysis.impactPlayerId) || null },
          impactReplacesPlayer: { playerId: analysis.impactReplacesPlayerId, name: idToName.get(analysis.impactReplacesPlayerId) || null },
          rating: analysis.weightedScore,
          notes: analysis.notes
        } : null,
        // A manager's work-in-progress lineup is a live team-management draft.
        // It is intentionally visible before exit analysis, while ratings and
        // finalization remain guarded by the existing completed-analysis flow.
        customLineup: custom ? {
          playingXI: (custom.playingXI || []).map(id => ({ playerId: id, name: idToName.get(id) || null })),
          impactPlayer: { playerId: custom.impactPlayerId, name: idToName.get(custom.impactPlayerId) || null },
          impactReplacesPlayer: { playerId: custom.impactReplacesPlayerId, name: idToName.get(custom.impactReplacesPlayerId) || null },
          rating: customAnalysisMatches ? team.customLineupAnalysis.weightedScore : null,
          categoryScores: customAnalysisMatches ? team.customLineupAnalysis.categoryScores : null,
          analysisVersion: customAnalysisVersion,
          analysisHash: customAnalysisMatches ? custom.analysisHash || null : null
        } : null,
        finalXI: locked ? {
          version: team.lockedLineupVersion,
          playingXI: (team.lineupVersions.find(version => version.version === team.lockedLineupVersion)?.playingXI || []).map(id => ({ playerId: id, name: idToName.get(id) || null })),
          impactPlayerId: team.finalImpactPlayerId || custom?.impactPlayerId || null,
          impactRating: team.lockedImpactAnalysis?.weightedScore ?? null,
          impactCategoryScores: team.lockedImpactAnalysis?.categoryScores ?? null
        } : null,
        locked,
        lockedVersion: team.lockedLineupVersion,
        exitAttemptCount: exit?.attemptCount || 0,
        nextRetryAt: exit?.nextRetryAt || null
      };
    });
    const rankings = records.filter(record => publicStatuses.has(record.status) && Number.isFinite(record.squadStrength))
      .sort((a, b) => b.squadStrength - a.squadStrength || a.teamName.localeCompare(b.teamName))
      .map((record, index) => ({ rank: index + 1, teamName: record.teamName, squadStrength: record.squadStrength, categoryScores: record.categoryScores }));
    return res.json({ roomId, edition, auctionRoomStatus: room.auctionStatus, teams: records, rankings, host: req.roomMembership?.userType === "HOST", managerTeam: req.roomMembership?.teamName || null });
  } catch (_error) { return res.status(500).json({ success: false, message: "Could not load franchise analysis." }); }
};

exports.saveCustomLineup = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || "").trim().toUpperCase();
    const teamName = normalizeTeam(req.params.teamName);
    if (req.roomMembership?.teamName !== teamName) return res.status(403).json({ success: false, message: "Only this franchise manager can edit its lineup." });
    const team = await Team.findOne({ roomId, teamName });
    if (!team) return res.status(404).json({ success: false, message: "Franchise not found." });
    if (Number.isInteger(team.lockedLineupVersion)) return res.status(409).json({ success: false, message: "The final XI is locked. Ask the host to reopen it." });
    const roster = infoFor(team, team.edition || "2025-mega");
    const xi = Array.isArray(req.body.playingXI) ? req.body.playingXI.map(String) : [];
    if (xi.length > 11 || new Set(xi).size !== xi.length || xi.some(id => !roster.some(player => player.playerId === id))) return res.status(400).json({ success: false, message: "Draft must contain up to 11 unique players from this franchise." });
    if (xi.some(id => roster.find(player => player.playerId === id)?.isOverseas == null)) return res.status(400).json({ success: false, message: "Nationality must be verified for each selected player." });
    if (xi.filter(id => roster.find(player => player.playerId === id)?.isOverseas === true).length > 4) return res.status(400).json({ success: false, message: "Playing XI cannot exceed four overseas players." });
    const impactPlayerId = String(req.body.impactPlayerId || "");
    const impactReplacesPlayerId = String(req.body.impactReplacesPlayerId || "");
    if (impactPlayerId && !roster.some(player => player.playerId === impactPlayerId && !xi.includes(player.playerId))) return res.status(400).json({ success: false, message: "Impact Player must be a separate player from this squad." });
    if (impactReplacesPlayerId && !xi.includes(impactReplacesPlayerId)) return res.status(400).json({ success: false, message: "Choose a replacement from the Playing XI." });
    if (impactPlayerId && roster.find(player => player.playerId === impactPlayerId)?.isOverseas == null) return res.status(400).json({ success: false, message: "Impact Player nationality must be verified." });
    if (impactPlayerId && impactReplacesPlayerId) {
      const overseas = id => Number(roster.find(player => player.playerId === id)?.isOverseas === true);
      if (xi.reduce((n, id) => n + overseas(id), 0) - overseas(impactReplacesPlayerId) + overseas(impactPlayerId) > 4) return res.status(400).json({ success: false, message: "Impact substitution would exceed four overseas players." });
    }
    const customLineup = { playingXI: xi, impactPlayerId: impactPlayerId || null, impactReplacesPlayerId: impactReplacesPlayerId || null, draftUpdatedAt: new Date(), draftUpdatedBy: req.roomMembership.managerName };
    team.customLineup = customLineup;
    await team.save();
    emit(socketIO(req), roomId, "customXIUpdated", { teamName, playingXI: xi, impactPlayerId: customLineup.impactPlayerId, impactReplacesPlayerId: customLineup.impactReplacesPlayerId });
    return res.json({ success: true, customLineup });
  } catch (_error) { return res.status(500).json({ success: false, message: "Could not save custom XI." }); }
};

exports.analyseCustomLineup = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || "").trim().toUpperCase();
    const teamName = normalizeTeam(req.params.teamName);
    if (req.roomMembership?.teamName !== teamName) return res.status(403).json({ success: false, message: "Only this franchise manager can analyse its custom XI." });
    const team = await Team.findOne({ roomId, teamName });
    const exit = await FranchiseExit.findOne({ roomId, teamName, status: { $in: [...publicStatuses] } });
    if (!team || !exit?.analysis) return res.status(409).json({ success: false, message: "A successful franchise analysis is required first." });
    const roster = infoFor(team, team.edition || exit.edition);
    const isLockedReassessment = Number.isInteger(team.lockedLineupVersion) && req.body.reassessLocked === true;
    if (Number.isInteger(team.lockedLineupVersion) && !isLockedReassessment) return res.status(409).json({ success: false, message: "The final XI is locked. Ask the host to reopen it." });
    const lockedVersion = isLockedReassessment ? team.lineupVersions.find(version => version.version === team.lockedLineupVersion) : null;
    const combination = isLockedReassessment
      ? validateCombination(roster, { playingXI: lockedVersion?.playingXI, impactPlayerId: req.body.impactPlayerId || team.finalImpactPlayerId, impactReplacesPlayerId: req.body.impactReplacesPlayerId || team.customLineup?.impactReplacesPlayerId })
      : validateCombination(roster, team.customLineup || {});
    const rosterNames = roster.map(player => player.name).filter(Boolean);
    const [legacyStats, careerStats] = rosterNames.length ? await Promise.all([
      PlayerStats.find({ playerName: { $in: rosterNames } }).lean(),
      CareerStats.find({ playerName: { $in: rosterNames } }).lean()
    ]) : [[], []];
    const normalizeStatsName = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const statsByName = new Map();
    for (const stats of [...legacyStats, ...careerStats]) {
      const key = normalizeStatsName(stats.playerName);
      statsByName.set(key, { ...(statsByName.get(key) || {}), ...stats });
    }
    const analysisRoster = roster.map(player => ({ ...player, stats: statsByName.get(normalizeStatsName(player.name)) || null }));
    const requestHash = customAnalysisHash(combination);
    const cached = (exit.customAnalyses || []).find(item => item.requestHash === requestHash && item.status === "COMPLETED");
    if (cached) {
      if (isLockedReassessment) {
        team.finalImpactPlayerId = combination.impactPlayerId;
        team.lockedImpactAnalysis = cached.analysis;
      } else {
        team.customLineupAnalysis = cached.analysis;
        team.customLineup = { ...team.customLineup.toObject?.() || team.customLineup, ...combination, categoryScores: cached.analysis.categoryScores, weightedScore: cached.analysis.weightedScore, analysisHash: requestHash };
      }
      await team.save();
      return res.json({ success: true, cached: true, analysis: cached.analysis });
    }
    const inFlight = (exit.customAnalyses || []).find(item => item.requestHash === requestHash && item.status === "PENDING");
    if (inFlight) return res.status(202).json({ success: true, pending: true, requestHash });
    const latest = (exit.customAnalyses || []).slice(-1)[0];
    if (latest && Date.now() - new Date(latest.createdAt).getTime() < 30_000) return res.status(429).json({ success: false, message: "Please wait 30 seconds between new AI analyses." });
    const reserved = await FranchiseExit.findOneAndUpdate(
      { _id: exit._id, $or: [
        { customAnalyses: { $not: { $elemMatch: { requestHash } } } },
        { customAnalyses: { $elemMatch: { requestHash, status: "FAILED" } } }
      ] },
      { $push: { customAnalyses: { requestHash, status: "PENDING", createdAt: new Date(), createdBy: req.roomMembership.managerName } } },
      { new: true }
    );
    if (!reserved) return res.status(202).json({ success: true, pending: true, requestHash });
    emit(socketIO(req), roomId, "aiAnalysisPending", { teamName, custom: true });
    let analysis;
    try {
      analysis = await requestAnalysis(analysisRoster, combination);
    } catch (error) {
      await FranchiseExit.updateOne({ _id: exit._id, "customAnalyses.requestHash": requestHash }, { $set: { "customAnalyses.$.status": "FAILED", "customAnalyses.$.errorCode": String(error.code || "ANALYSIS_FAILED").slice(0, 80), "customAnalyses.$.completedAt": new Date() } });
      throw error;
    }
    const saved = { requestHash, analysis, status: "COMPLETED", createdAt: new Date(), createdBy: req.roomMembership.managerName };
    await FranchiseExit.updateOne({ _id: exit._id, "customAnalyses.requestHash": requestHash }, { $set: { "customAnalyses.$.status": "COMPLETED", "customAnalyses.$.analysis": analysis, "customAnalyses.$.completedAt": saved.createdAt } });
    if (isLockedReassessment) {
      team.finalImpactPlayerId = combination.impactPlayerId;
      team.lockedImpactAnalysis = analysis;
      team.exitAudit.push({ action: "LOCKED_IMPACT_REASSESSED", actor: req.roomMembership.managerName, at: saved.createdAt, version: team.lockedLineupVersion, impactPlayerId: combination.impactPlayerId, analysisHash: requestHash });
    } else {
      team.customLineup = { ...team.customLineup.toObject?.() || team.customLineup, ...combination, categoryScores: analysis.categoryScores, weightedScore: analysis.weightedScore, analysisHash: requestHash };
      team.customLineupAnalysis = analysis;
    }
    team.lineupVersions.push({ version: team.lineupVersions.length + 1, source: isLockedReassessment ? "LOCKED_IMPACT_ANALYSIS" : "CUSTOM_ANALYSIS", ...combination, categoryScores: analysis.categoryScores, weightedScore: analysis.weightedScore, analysisHash: requestHash, createdAt: saved.createdAt, createdBy: req.roomMembership.managerName });
    await team.save();
    emit(socketIO(req), roomId, "customXIUpdated", { teamName, playingXI: combination.playingXI, impactPlayerId: combination.impactPlayerId, rating: analysis.weightedScore });
    return res.json({ success: true, cached: false, analysis });
  } catch (error) { return handleError(res, error); }
};

exports.lockLineup = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || "").trim().toUpperCase();
    const teamName = normalizeTeam(req.params.teamName);
    if (req.roomMembership?.teamName !== teamName) return res.status(403).json({ success: false, message: "Only this franchise manager can lock its XI." });
    const team = await Team.findOne({ roomId, teamName });
    if (!team) return res.status(404).json({ success: false, message: "Franchise not found." });
    if (!publicStatuses.has(team.exitStatus)) return res.status(409).json({ success: false, message: "Exit analysis is not complete." });
    if (Number.isInteger(team.lockedLineupVersion)) return res.status(409).json({ success: false, message: "The final XI is already locked." });
    const roster = infoFor(team, team.edition || "2025-mega");
    const combination = validateCombination(roster, team.customLineup || {});
    const selectedHash = customAnalysisHash(combination);
    const matching = (team.lineupVersions || []).find(version => version.analysisHash === selectedHash);
    if (!matching) return res.status(409).json({ success: false, message: "Analyse this exact XI and Impact Player before locking." });
    const version = team.lineupVersions.length;
    const lockRecord = { ...matching.toObject?.() || matching, version, source: "FINAL_LOCK", lockedAt: new Date(), lockedBy: req.roomMembership.managerName };
    team.lineupVersions.push(lockRecord);
    team.lockedLineupVersion = version;
    team.finalImpactPlayerId = combination.impactPlayerId;
    team.exitAudit.push({ action: "XI_LOCKED", actor: req.roomMembership.managerName, at: lockRecord.lockedAt, version });
    await team.save();
    emit(socketIO(req), roomId, "xiLocked", { teamName, version, playingXI: combination.playingXI, impactPlayerId: combination.impactPlayerId });
    return res.json({ success: true, version, locked: true });
  } catch (error) { return handleError(res, error); }
};

exports.reopenLineup = async (req, res) => {
  try {
    if (req.roomMembership?.userType !== "HOST") return res.status(403).json({ success: false, message: "Only the authenticated host can reopen a locked XI." });
    if (req.body.confirm !== true) return res.status(400).json({ success: false, message: "Confirm reopening this final XI." });
    const roomId = String(req.params.roomId || "").trim().toUpperCase();
    const teamName = normalizeTeam(req.params.teamName);
    const team = await Team.findOne({ roomId, teamName });
    if (!team || !Number.isInteger(team.lockedLineupVersion)) return res.status(409).json({ success: false, message: "This franchise has no locked XI to reopen." });
    const previousVersion = team.lockedLineupVersion;
    const now = new Date();
    team.exitAudit.push({ action: "XI_REOPENED", actor: req.roomMembership.managerName, at: now, previousVersion, nextVersion: team.lineupVersions.length + 1, confirmation: true });
    team.lockedLineupVersion = null;
    await team.save();
    emit(socketIO(req), roomId, "xiReopened", { teamName, previousVersion, nextVersion: team.lineupVersions.length + 1 });
    return res.json({ success: true, locked: false, previousVersion, nextVersion: team.lineupVersions.length + 1 });
  } catch (error) { return handleError(res, error); }
};

exports.updateImpactAfterLock = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || "").trim().toUpperCase();
    const teamName = normalizeTeam(req.params.teamName);
    if (req.roomMembership?.teamName !== teamName) return res.status(403).json({ success: false, message: "Only this franchise manager can change its Impact Player." });
    const team = await Team.findOne({ roomId, teamName });
    if (!team || !Number.isInteger(team.lockedLineupVersion)) return res.status(409).json({ success: false, message: "Lock the final XI before changing its Impact Player independently." });
    const locked = team.lineupVersions.find(version => version.version === team.lockedLineupVersion);
    const roster = infoFor(team, team.edition || "2025-mega");
    const selection = validateCombination(roster, { playingXI: locked.playingXI, impactPlayerId: req.body.impactPlayerId, impactReplacesPlayerId: req.body.impactReplacesPlayerId });
    team.finalImpactPlayerId = selection.impactPlayerId;
    team.customLineup = { ...team.customLineup.toObject?.() || team.customLineup, impactPlayerId: selection.impactPlayerId, impactReplacesPlayerId: selection.impactReplacesPlayerId };
    team.exitAudit.push({ action: "LOCKED_XI_IMPACT_UPDATED", actor: req.roomMembership.managerName, at: new Date(), version: team.lockedLineupVersion, impactPlayerId: selection.impactPlayerId });
    await team.save();
    emit(socketIO(req), roomId, "customXIUpdated", { teamName, finalImpactPlayerId: selection.impactPlayerId, locked: true });
    return res.json({ success: true, impactPlayerId: selection.impactPlayerId, playingXIUnchanged: true });
  } catch (error) { return handleError(res, error); }
};

exports.verifyPlayerClassification = async (req, res) => {
  try {
    if (req.roomMembership?.userType !== "HOST") return res.status(403).json({ success: false, message: "Only the authenticated host can verify player classifications." });
    const roomId = String(req.params.roomId || "").trim().toUpperCase();
    const teamName = normalizeTeam(req.params.teamName);
    const { playerId, country, isWicketkeeper, sourceNote } = req.body;
    if (!String(country || "").trim() || typeof isWicketkeeper !== "boolean" || !String(sourceNote || "").trim()) {
      return res.status(400).json({ success: false, message: "Provide a verified country, wicketkeeper classification, and source note." });
    }
    const team = await Team.findOne({ roomId, teamName });
    if (!team) return res.status(404).json({ success: false, message: "Franchise not found." });
    if (publicStatuses.has(team.exitStatus)) return res.status(409).json({ success: false, message: "Classifications are immutable after a franchise completes exit." });
    const roster = infoFor(team, team.edition || "2025-mega");
    const verifiedId = String(playerId || "");
    const index = roster.findIndex(player => player.playerId === verifiedId);
    if (index < 0) return res.status(404).json({ success: false, message: "Player is not in this franchise squad." });
    const original = team.squad[index];
    original.country = String(country).trim();
    original.isWicketkeeper = isWicketkeeper;
    const at = new Date();
    team.exitAudit.push({ action: "PLAYER_CLASSIFICATION_VERIFIED", actor: req.roomMembership.managerName, at, playerId: verifiedId, country: original.country, isWicketkeeper, sourceNote: String(sourceNote).trim().slice(0, 300) });
    await team.save();
    const exit = await FranchiseExit.findOne({ roomId, teamName, status: "EXIT_PENDING" });
    if (exit) {
      const oldAttempt = { attemptId: exit.attemptId, trigger: exit.trigger, status: exit.status, squadVersion: exit.squadVersion, squadSnapshot: exit.squadSnapshot, attemptCount: exit.attemptCount, nextRetryAt: exit.nextRetryAt, archivedAt: at };
      const nextSnapshot = createSquadSnapshot(team, Number(exit.squadVersion || 0) + 1);
      const nextAttemptId = crypto.randomUUID();
      exit.attemptHistory.push(oldAttempt);
      exit.squadSnapshot = nextSnapshot.players;
      exit.squadVersion = nextSnapshot.version;
      exit.attemptId = nextAttemptId;
      exit.attemptCount = 0;
      exit.nextRetryAt = null;
      exit.lastErrorCode = null;
      exit.audit.push({ action: "VERIFIED_SNAPSHOT_CREATED", actor: req.roomMembership.managerName, at, previousVersion: oldAttempt.squadVersion, squadVersion: nextSnapshot.version, sourceNote: String(sourceNote).trim().slice(0, 300) });
      await exit.save();
      team.exitSnapshot = nextSnapshot;
      team.exitAttemptId = nextAttemptId;
      team.exitAudit.push({ action: "VERIFIED_SNAPSHOT_CREATED", actor: req.roomMembership.managerName, at, squadVersion: nextSnapshot.version, sourceNote: String(sourceNote).trim().slice(0, 300) });
      await team.save();
      exitJobs.run(() => processAttempt(roomId, teamName, nextAttemptId, socketIO(req))).catch(() => {});
    }
    emit(socketIO(req), roomId, "playerClassificationVerified", { teamName, playerId: verifiedId, refreshedPendingSnapshot: Boolean(exit) });
    return res.json({ success: true, playerId: verifiedId, refreshedPendingSnapshot: Boolean(exit) });
  } catch (error) { return handleError(res, error); }
};

exports.getHostAudit = async (req, res) => {
  try {
    if (req.roomMembership?.userType !== "HOST") return res.status(403).json({ success: false, message: "Host authorization is required." });
    const roomId = String(req.params.roomId || "").trim().toUpperCase();
    const [exits, teams] = await Promise.all([FranchiseExit.find({ roomId }).select("teamName status trigger attemptId attemptCount nextRetryAt lastErrorCode audit").lean(), Team.find({ roomId }).select("teamName exitAudit lineupVersions lockedLineupVersion").lean()]);
    return res.json({ exits, teams: teams.map(team => ({ teamName: team.teamName, exitAudit: team.exitAudit || [], versions: team.lineupVersions || [], lockedLineupVersion: team.lockedLineupVersion })) });
  } catch (_error) { return res.status(500).json({ success: false, message: "Could not load host audit records." }); }
};

exports.recoverPendingExits = async io => {
  const orphaned = await Team.find({ exitStatus: "EXIT_PENDING", exitAttemptId: { $ne: null } }).select("roomId teamName edition exitAttemptId exitTrigger exitSnapshot").lean();
  for (const team of orphaned) {
    await FranchiseExit.findOneAndUpdate(
      { roomId: team.roomId, teamName: team.teamName },
      { $setOnInsert: {
        roomId: team.roomId, edition: team.edition || "2025-mega", teamName: team.teamName,
        attemptId: team.exitAttemptId, status: "EXIT_PENDING", trigger: team.exitTrigger || "MANAGER",
        squadVersion: team.exitSnapshot?.version || 1, squadSnapshot: team.exitSnapshot?.players || [],
        audit: [{ action: "EXIT_RECOVERED", actor: "SYSTEM", at: new Date() }]
      } },
      { upsert: true }
    );
  }
  const pending = await FranchiseExit.find({ status: "EXIT_PENDING" }).select("roomId teamName attemptId").lean();
  for (const item of pending) exitJobs.run(() => processAttempt(item.roomId, item.teamName, item.attemptId, io)).catch(() => {});
};

exports.stopBackgroundJobs = exitJobs.stop;
exports.drainBackgroundJobs = exitJobs.drain;
exports.beginExitInternal = beginExit;
exports.finishRoomIfReady = finishRoomIfReady;
