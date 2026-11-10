function buildBidStateFilter({ roomId, currentBid, leadingTeam, currentIndex, unsoldCurrentIndex, playerId }, now = new Date()) {
  return {
    roomId,
    currentBid: Number(currentBid || 0),
    leadingTeam: String(leadingTeam || "None"),
    currentIndex: Number(currentIndex || 0),
    unsoldCurrentIndex: Number(unsoldCurrentIndex || 0),
    activePlayerId: String(playerId || ""),
    auctionStarted: true,
    isPaused: { $ne: true },
    rtmState: null,
    timerStatus: { $in: ["ACTIVE", null] },
    deadlineAt: { $gt: now }
  };
}

function buildBidStateUpdate({ newBid, teamName, timerLimit, deadlineAt, operationId }) {
  return { $set: {
    currentBid: Number(newBid),
    leadingTeam: String(teamName),
    timerLimit: Number(timerLimit),
    timeLeft: Number(timerLimit),
    deadlineAt: new Date(deadlineAt),
    bidOperationId: String(operationId),
    timerStatus: "ACTIVE"
  } };
}

async function acceptBidState(AuctionState, expected, accepted, now = new Date()) {
  return AuctionState.findOneAndUpdate(
    buildBidStateFilter(expected, now),
    buildBidStateUpdate(accepted),
    { new: true }
  );
}

module.exports = { buildBidStateFilter, buildBidStateUpdate, acceptBidState };
