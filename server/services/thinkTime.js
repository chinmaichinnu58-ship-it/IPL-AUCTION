const THINK_TIME_MS = 4000;

function buildThinkTimeFilter({ roomId, playerId, currentBid, leadingTeam, deadlineAt, teamName }, now = new Date()) {
  return {
    roomId,
    activePlayerId: String(playerId),
    currentBid: Number(currentBid || 0),
    leadingTeam: String(leadingTeam || "None"),
    deadlineAt: { $eq: new Date(deadlineAt), $gt: now },
    auctionStarted: true,
    isPaused: { $ne: true },
    rtmState: null,
    timerStatus: { $in: ["ACTIVE", null] },
    thinkTimeUses: { $not: { $elemMatch: { playerId: String(playerId), teamName: String(teamName).toUpperCase() } } }
  };
}

function buildThinkTimeUpdate({ playerId, teamName, deadlineAt, now = new Date() }) {
  const extendedDeadline = new Date(new Date(deadlineAt).getTime() + THINK_TIME_MS);
  const timeLeft = Math.max(1, Math.ceil((extendedDeadline.getTime() - now.getTime()) / 1000));
  return {
    $set: { deadlineAt: extendedDeadline, timeLeft, timerStatus: "ACTIVE" },
    $push: { thinkTimeUses: { playerId: String(playerId), teamName: String(teamName).toUpperCase(), usedAt: now } }
  };
}

async function extendThinkTime(AuctionState, expected, teamName, now = new Date()) {
  const state = await AuctionState.findOne({ roomId: expected.roomId }).select("activePlayerId currentBid leadingTeam deadlineAt auctionStarted isPaused rtmState timerStatus thinkTimeUses").lean();
  if (!state?.deadlineAt || state.timerStatus === "EXPIRING" || state.timerStatus === "RTM" || state.isPaused || !state.auctionStarted) return null;
  const playerId = String(expected.playerId);
  const deadlineAt = new Date(state.deadlineAt);
  if (String(state.activePlayerId || "") !== playerId || deadlineAt.getTime() <= now.getTime()) return null;
  if (state.rtmState?.active || (state.thinkTimeUses || []).some(use => String(use.playerId) === playerId && String(use.teamName).toUpperCase() === String(teamName).toUpperCase())) return null;
  return AuctionState.findOneAndUpdate(
    buildThinkTimeFilter({ ...expected, currentBid: state.currentBid, leadingTeam: state.leadingTeam, deadlineAt, teamName }, now),
    buildThinkTimeUpdate({ playerId, teamName, deadlineAt, now }),
    { new: true }
  );
}

module.exports = { THINK_TIME_MS, buildThinkTimeFilter, buildThinkTimeUpdate, extendThinkTime };
