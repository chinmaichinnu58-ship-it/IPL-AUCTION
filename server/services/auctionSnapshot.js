const mongoose = require('mongoose');
const AuctionState = require('../models/AuctionState');
const Player = require('../models/Player');
const ReleasedPlayer = require('../models/ReleasedPlayer');
const UnsoldPlayer = require('../models/UnsoldPlayer');
const { get2026AuctionPlayers } = require('./auctionEdition');

const SNAPSHOT_FIELDS = [
  'roomId stateRevision auctionStarted activePlayerId acceleratedMode currentBid leadingTeam',
  'timerStatus isPaused deadlineAt timeLeft timerLimit soldCount unsoldCount lastResult rtmState thinkTimeUses'
].join(' ');
const SNAPSHOT_HEARTBEAT_MS = 10000;

function publicAuctionSnapshot(state, player, serverNow = Date.now()) {
  return {
    roomId: state.roomId, revision: Number(state.stateRevision || 0),
    auctionStarted: Boolean(state.auctionStarted), activePlayerId: state.activePlayerId || null,
    player: player || null, currentBid: Number(state.currentBid || 0), leadingTeam: state.leadingTeam || 'None',
    timerStatus: state.timerStatus || 'RESOLVED', isPaused: Boolean(state.isPaused),
    deadlineAt: state.deadlineAt ? new Date(state.deadlineAt).toISOString() : null,
    timeLeft: Number(state.timeLeft || 0), timerLimit: Number(state.timerLimit || 6), serverNow,
    soldCount: Number(state.soldCount || 0), unsoldCount: Number(state.unsoldCount || 0),
    lastResult: state.lastResult || null,
    rtmState: state.rtmState?.active ? { ...state.rtmState, highestBid: state.rtmState.currentBid,
      counterBidAmount: state.rtmState.currentBid } : null,
    thinkTimeUses: (state.thinkTimeUses || []).filter(use => String(use.playerId) === String(state.activePlayerId))
      .map(use => String(use.teamName || '').toUpperCase())
  };
}

async function readSnapshotPlayer(state) {
  const id = String(state.activePlayerId || '');
  if (!id) return null;
  if (id.startsWith('2026-')) return get2026AuctionPlayers().find(p => String(p._id) === id) || null;
  if (!mongoose.isValidObjectId(id)) return null;
  if (state.acceleratedMode) return UnsoldPlayer.findById(id).lean();
  return (await Player.findById(id).lean()) || ReleasedPlayer.findById(id).lean();
}

function startAuctionSnapshotPublisher(io, formatPlayer, intervalMs = 1000) {
  let busy = false;
  const cache = new Map();
  const poll = async () => {
    if (busy) return;
    const roomIds = [...io.sockets.adapter.rooms.keys()].filter(id =>
      /^[A-Z0-9]+$/.test(id) && io.sockets.adapter.rooms.get(id)?.size);
    if (!roomIds.length) { cache.clear(); return; }
    busy = true;
    try {
      const states = await AuctionState.find({ roomId: { $in: roomIds }, auctionStarted: true })
        .select(SNAPSHOT_FIELDS).lean();
      const present = new Set(states.map(s => s.roomId));
      for (const id of cache.keys()) if (!present.has(id)) cache.delete(id);
      for (const state of states) {
        const previous = cache.get(state.roomId);
        let player = previous?.player;
        if (!previous || previous.playerId !== state.activePlayerId) {
          const raw = await readSnapshotPlayer(state);
          player = raw ? formatPlayer(raw) : null;
        }
        const members = [...(io.sockets.adapter.rooms.get(state.roomId) || [])].sort().join(',');
        const revision = Number(state.stateRevision || 0);
        const now = Date.now();
        if (previous && previous.revision === revision && previous.members === members &&
          now - previous.sentAt < SNAPSHOT_HEARTBEAT_MS) continue;
        cache.set(state.roomId, { playerId: state.activePlayerId, player, revision, members, sentAt: now });
        // Send on changes, new local connections, and periodic clock synchronization.
        const local = io.local || io;
        local.to(state.roomId).emit('auctionStateSnapshot', publicAuctionSnapshot(state, player));
      }
    } catch (error) {
      console.error('[Auction] Snapshot publication failed:', error.message);
    } finally { busy = false; }
  };
  const timer = setInterval(poll, intervalMs);
  timer.unref?.();
  return () => { clearInterval(timer); cache.clear(); };
}

module.exports = { publicAuctionSnapshot, readSnapshotPlayer, startAuctionSnapshotPublisher };
