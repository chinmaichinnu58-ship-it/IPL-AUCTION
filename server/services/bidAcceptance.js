const { isValidBidAmount, nextBidAmount } = require('./bidRules');

function captureBidState(roomId, room, playerId) {
  return {
    roomId, playerId,
    currentBid: Number(room.currentBid || 0),
    leadingTeam: String(room.leadingTeam || 'None'),
    currentIndex: Number(room.currentIndex || 0),
    unsoldCurrentIndex: Number(room.unsoldCurrentIndex || 0)
  };
}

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

// The same immutable snapshot is used for validation and the database comparison.
async function acceptValidatedBid(AuctionState, expected, accepted, basePrice, now = new Date()) {
  if (!isValidBidAmount(accepted.newBid, expected.currentBid, basePrice)) {
    return { accepted: false, nextBid: nextBidAmount(expected.currentBid, basePrice) };
  }
  const state = await acceptBidState(AuctionState, expected, accepted, now);
  if (state) return { accepted: true, state };
  const latest = await AuctionState.findOne({ roomId: expected.roomId }).lean();
  return { accepted: false, nextBid: latest ? nextBidAmount(latest.currentBid, basePrice) : null };
}

// The marker is written in the same atomic update as the accepted bid. A matching
// marker therefore identifies a committed bid, and cannot clear a newer bid.
async function clearCompletedBidOperation(AuctionState, roomId, operationId) {
  if (!operationId) return true;
  const result = await AuctionState.updateOne(
    { roomId, bidOperationId: operationId },
    { $set: { bidOperationId: null } }
  );
  return Boolean(result.matchedCount ?? result.n);
}

module.exports = { captureBidState, buildBidStateFilter, buildBidStateUpdate, acceptBidState, acceptValidatedBid, clearCompletedBidOperation };
