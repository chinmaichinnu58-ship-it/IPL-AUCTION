const mongoose = require('mongoose');
const AuctionRoom = require('../models/AuctionRoom');
const Team = require('../models/Team');
const { validateAndPriceCustomRetentions } = require('./customRetention');
const { retentionPlayerId, nationality, squadCounts } = require('./squadIdentity');
const { normalizePlayerName } = require('./playerProfile');

async function settleCustomRetention(roomId, teamName, players, options = {}, confirmed = false) {
  const validation = validateAndPriceCustomRetentions(players, options);
  if (!validation.valid) throw Object.assign(new Error(validation.message), { statusCode: 400 });
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const room = await AuctionRoom.findOneAndUpdate(
        { roomCode: roomId, auctionType: 'mega', retentionMode: 'CUSTOM_2024', retentionFinalized: { $ne: true } },
        { $inc: { retentionRevision: 1 }, $set: { retentionStatus: 'IN_PROGRESS' } }, { new: true, session }
      );
      if (!room) throw Object.assign(new Error('Custom retention is unavailable or finalized.'), { statusCode: 409 });
      const teams = await Team.find({ roomId }).session(session);
      const team = teams.find(t => t.teamName === teamName);
      if (!team || (team.exitStatus && team.exitStatus !== 'ACTIVE')) throw Object.assign(new Error('Franchise is unavailable for retention.'), { statusCode: 409 });
      if (confirmed && team.retentionConfirmed) { result = { alreadyConfirmed: true }; return; }
      const previousNames = new Set((team.retentionSelection || []).map(p => normalizePlayerName(p.playerName)));
      if ((team.squad || []).some(p => !previousNames.has(normalizePlayerName(p.playerName)))) {
        throw Object.assign(new Error('Retention cannot replace players already acquired by this franchise.'), { statusCode: 409 });
      }
      const selection = validation.players.map((p, index) => ({
        playerId: retentionPlayerId(p.name || p.playerName), playerName: p.name || p.playerName,
        country: p.country, role: p.role, cappedStatus: p.cappedStatus, photoUrl: p.photoUrl || '',
        historicalRetentionPrice: p.historicalRetentionPrice || 0,
        simulatorRetentionPrice: p.simulatorRetentionPrice, retentionOrder: index + 1
      }));
      const names = new Set(selection.map(p => normalizePlayerName(p.playerName)));
      const ids = new Set(selection.map(p => p.playerId));
      if (ids.size !== selection.length || selection.some(p => nationality(p) === null)) throw Object.assign(new Error('Duplicate player or unverified nationality.'), { statusCode: 400 });
      for (const other of teams.filter(t => t.teamName !== teamName)) {
        if ((other.squad || []).some(p => ids.has(String(p.playerId || '')) || names.has(normalizePlayerName(p.playerName)))) {
          throw Object.assign(new Error('A selected player is already owned by another franchise.'), { statusCode: 409 });
        }
      }
      const squad = selection.map(p => ({ playerId: p.playerId, playerName: p.playerName, country: p.country,
        role: p.role, cappedStatus: p.cappedStatus, isOverseas: nationality(p), photoUrl: p.photoUrl, price: p.simulatorRetentionPrice }));
      const counts = squadCounts(squad);
      team.retentionSelection = selection;
      team.retainedPlayers = selection.map(p => p.playerName);
      team.squad = squad;
      team.retentionCost = validation.budget.totalDeduction;
      const available = Number(team.purse || 0) + Number(team.retentionCost || 0);
      if (available < validation.budget.totalDeduction) throw Object.assign(new Error('Insufficient purse for this retention.'), { statusCode: 409 });
      team.purse = available - validation.budget.totalDeduction;
      team.rtmCardsRemaining = validation.budget.remainingRtmCards;
      team.indianCount = counts.indianCount;
      team.overseasCount = counts.overseasCount;
      team.retentionConfirmed = confirmed;
      team.retentionConfirmedAt = confirmed ? new Date() : null;
      await team.save({ session });
      result = { retentionSelection: selection, ...validation.budget, remainingPurse: team.purse };
    });
    return result;
  } finally { await session.endSession(); }
}

module.exports = { settleCustomRetention };
