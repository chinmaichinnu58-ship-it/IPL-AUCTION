const mongoose = require('mongoose');
const Trade = require('../models/Trade');
const Team = require('../models/Team');
const AuctionRoom = require('../models/AuctionRoom');
const { cancelPendingTrades } = require('../services/tradeLifecycle');
const { squadPlayerId, resolveTradePlayers, prepareTrade } = require('../services/squadIdentity');

const clean = value => typeof value === 'string' ? value.trim() : '';
const cleanPlayers = value => Array.isArray(value) ? value.map(clean).filter(Boolean) : [];
const toNumber = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const emitTrade = (req, roomId, trade, message) => {
  const io = req.app.get('io');
  if (io) {
    io.to(roomId).emit('tradeUpdated', { roomId, trade, message });
    io.to(roomId).emit('tradeNotification', { roomId, targetTeam: trade.toTeam, trade });
  }
};

exports.listTrades = async (req, res) => {
  try {
    const roomId = clean(req.params.roomId), teamName = clean(req.params.teamName);
    if (!roomId || !teamName) return res.status(400).json({ message: 'Room and team are required.' });
    if (req.roomMembership && req.roomMembership.teamName !== teamName) return res.status(403).json({ message: 'You can only view trades involving your selected team.' });
    // No small result cap: managers can make multiple offers throughout the auction.
    const trades = await Trade.find({ roomId, $or: [{ fromTeam: teamName }, { toTeam: teamName }] }).sort({ createdAt: -1 }).limit(300).lean();
    res.json(trades);
  } catch (error) { res.status(500).json({ message: 'Could not load trades.', error: error.message }); }
};

exports.proposeTrade = async (req, res) => {
  try {
    const roomId = clean(req.body.roomId), fromTeam = clean(req.body.fromTeam), toTeam = clean(req.body.toTeam);
    const offeredPlayers = cleanPlayers(req.body.offeredPlayers ?? (req.body.offeredPlayer ? [req.body.offeredPlayer] : []));
    const requestedPlayers = cleanPlayers(req.body.requestedPlayers ?? (req.body.requestedPlayer ? [req.body.requestedPlayer] : []));
    const cashFromSender = Number(req.body.cashFromSender ?? 0);
    if (!roomId || !fromTeam || !toTeam) return res.status(400).json({ message: 'Room and both teams are required.' });
    if (req.roomMembership?.teamName !== fromTeam) return res.status(403).json({ message: 'You can only propose a trade for your selected team.' });
    const room = await AuctionRoom.findOne({ roomCode: roomId }).lean();
    if (!room) return res.status(404).json({ message: 'Auction room not found.' });
    if (!room.tradeWindowOpen) return res.status(409).json({ message: 'The trade window is closed.' });
    if (cashFromSender > 0 && !room.allowCashTrades) return res.status(400).json({ message: 'Cash adjustments are disabled for this room.' });
    if (fromTeam === toTeam) return res.status(400).json({ message: 'Choose a different team.' });
    if (offeredPlayers.length > 3 || requestedPlayers.length > 3) return res.status(400).json({ message: 'You can include up to 3 players from each team in one deal.' });
    if (cashFromSender < 0 || !Number.isSafeInteger(cashFromSender)) return res.status(400).json({ message: 'Cash must be a whole number of rupees.' });
    if (!offeredPlayers.length && !requestedPlayers.length && cashFromSender === 0) return res.status(400).json({ message: 'Include at least one player or a cash amount.' });
    if (offeredPlayers.some(p => requestedPlayers.includes(p))) return res.status(400).json({ message: 'The same player cannot be included on both sides.' });

    const [sender, receiver] = await Promise.all([
      Team.findOne({ roomId, teamName: fromTeam }), Team.findOne({ roomId, teamName: toTeam })
    ]);
    if (!sender || !receiver) return res.status(404).json({ message: 'One or both teams were not found in this room.' });
    if ((sender.exitStatus && sender.exitStatus !== 'ACTIVE') || (receiver.exitStatus && receiver.exitStatus !== 'ACTIVE')) return res.status(409).json({ message: 'Trades involving a franchise in exit are frozen.' });
    if (toNumber(sender.purse) < cashFromSender) return res.status(400).json({ message: 'Your team does not have enough purse for this cash offer.' });
    let prepared;
    try { prepared = prepareTrade(sender, receiver, offeredPlayers, requestedPlayers, cashFromSender); }
    catch (error) { return res.status(400).json({ message: error.message }); }
    const offeredPlayerNames = resolveTradePlayers(sender.squad, offeredPlayers).map(p => p.playerName);
    const requestedPlayerNames = resolveTradePlayers(receiver.squad, requestedPlayers).map(p => p.playerName);

    // Every click creates its own proposal. Identical offers can be sent again after review.
    const trade = await Trade.create({ roomId, fromTeam, toTeam, offeredPlayers: prepared.offeredIds, requestedPlayers: prepared.requestedIds,
      offeredPlayerNames, requestedPlayerNames, identityVersion: 1, cashFromSender });
    emitTrade(req, roomId, trade.toObject(), `Trade proposal sent by ${fromTeam} to ${toTeam}.`);
    return res.status(201).json({ message: 'Trade proposal sent.', trade });
  } catch (error) { return res.status(500).json({ message: 'Could not create trade proposal.', error: error.message }); }
};

exports.respondToTrade = async (req, res) => {
  let session;
  try {
    const roomId = clean(req.body.roomId), teamName = clean(req.body.teamName), action = clean(req.body.action).toLowerCase();
    if (!roomId || !teamName || !['accept', 'reject'].includes(action)) return res.status(400).json({ message: 'Invalid trade response.' });
    if (req.roomMembership?.teamName !== teamName) return res.status(403).json({ message: 'You can only respond as your selected team.' });
    session = await mongoose.startSession();
    let updatedTrade;
    await session.withTransaction(async () => {
      const trade = await Trade.findOne({ _id: req.params.tradeId, roomId, toTeam: teamName, status: 'pending' }).session(session);
      if (!trade) throw Object.assign(new Error('This trade is no longer pending or does not belong to your team.'), { statusCode: 409 });
      const room = await AuctionRoom.findOne({ roomCode: roomId }).session(session);
      if (!room?.tradeWindowOpen) throw Object.assign(new Error('The trade window is closed.'), { statusCode: 409 });
      if (Number(trade.cashFromSender || 0) > 0 && !room.allowCashTrades) throw Object.assign(new Error('Cash adjustments are disabled for this room.'), { statusCode: 409 });
      if (action === 'reject') {
        trade.status = 'rejected'; trade.respondedAt = new Date(); await trade.save({ session }); updatedTrade = trade.toObject(); return;
      }
      const from = await Team.findOne({ roomId, teamName: trade.fromTeam }).session(session);
      const to = await Team.findOne({ roomId, teamName: trade.toTeam }).session(session);
      if (!from || !to) throw Object.assign(new Error('Team data not found.'), { statusCode: 404 });
      if ((from.exitStatus && from.exitStatus !== 'ACTIVE') || (to.exitStatus && to.exitStatus !== 'ACTIVE')) throw Object.assign(new Error('Trades involving a franchise in exit are frozen.'), { statusCode: 409 });
      const offered = trade.offeredPlayers?.length ? trade.offeredPlayers : (trade.offeredPlayer ? [trade.offeredPlayer] : []);
      const requested = trade.requestedPlayers?.length ? trade.requestedPlayers : (trade.requestedPlayer ? [trade.requestedPlayer] : []);
      let prepared;
      try {
        prepared = prepareTrade(from, to, offered, requested, Number(trade.cashFromSender || 0), !trade.identityVersion);
      } catch (error) { throw Object.assign(error, { statusCode: 409 }); }
      from.squad = prepared.fromSquad;
      to.squad = prepared.toSquad;
      from.purse = prepared.fromPurse;
      to.purse = prepared.toPurse;
      from.indianCount = prepared.fromCounts.indianCount;
      from.overseasCount = prepared.fromCounts.overseasCount;
      to.indianCount = prepared.toCounts.indianCount;
      to.overseasCount = prepared.toCounts.overseasCount;
      for (const [team, removed] of [[from, prepared.offeredIds], [to, prepared.requestedIds]]) {
        const ids = team.lineupPlayerIds;
        const selected = ids ? [...(ids.playingXI || []), ids.impactPlayer] : [];
        const oldNames = [...(team.playingXI || []), team.impactPlayer];
        const removedNames = team === from ? (trade.offeredPlayerNames || offered) : (trade.requestedPlayerNames || requested);
        if (removed.some(id => selected.includes(id)) || (!ids && removedNames.some(name => oldNames.includes(name)))) {
          team.lineupPlayerIds = null;
          team.playingXI = []; team.battingOrder = []; team.bowlingOptions = [];
          team.captain = ''; team.viceCaptain = ''; team.wicketKeeper = '';
          team.impactPlayer = ''; team.impactReplaces = '';
        }
      }
      await from.save({ session });
      await to.save({ session });
      trade.offeredPlayers = prepared.offeredIds;
      trade.requestedPlayers = prepared.requestedIds;
      trade.identityVersion = 1;
      trade.status = 'accepted'; trade.respondedAt = new Date(); await trade.save({ session });
      updatedTrade = trade.toObject();
    });
    const message = action === 'accept' ? `Trade accepted: ${updatedTrade.fromTeam} and ${updatedTrade.toTeam} completed a deal.` : `Trade rejected by ${teamName}.`;
    emitTrade(req, roomId, updatedTrade, message);
    return res.json({ message: action === 'accept' ? 'Trade accepted and squads/purses updated.' : 'Trade rejected.', trade: updatedTrade });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ message: error.message || 'Could not process trade.' });
  } finally { if (session) await session.endSession(); }
};

exports.getSettings = async (req, res) => {
  try {
    const room = await AuctionRoom.findOne({ roomCode: clean(req.params.roomId) }).select('tradeWindowOpen allowCashTrades').lean();
    if (!room) return res.status(404).json({ message: 'Auction room not found.' });
    return res.json({ tradeWindowOpen: room.tradeWindowOpen !== false, allowCashTrades: room.allowCashTrades === true });
  } catch (_error) { return res.status(500).json({ message: 'Could not load trade settings.' }); }
};

exports.updateSettings = async (req, res) => {
  let session;
  try {
    const roomId = clean(req.body.roomId);
    if (typeof req.body.open !== 'boolean' || typeof req.body.allowCashTrades !== 'boolean') {
      return res.status(400).json({ message: 'Trade window and cash settings must be boolean values.' });
    }
    if (!roomId) return res.status(400).json({ message: 'Room is required.' });
    if (req.roomMembership?.userType !== 'HOST') return res.status(403).json({ message: 'Only the host can change trade settings.' });

    session = await mongoose.startSession();
    let settings;
    await session.withTransaction(async () => {
      const room = await AuctionRoom.findOne({ roomCode: roomId }).session(session);
      if (!room) throw Object.assign(new Error('Auction room not found.'), { statusCode: 404 });
      room.tradeWindowOpen = req.body.open;
      room.allowCashTrades = req.body.allowCashTrades;
      await room.save({ session });
      const closedTradeCount = room.tradeWindowOpen
        ? 0
        : await cancelPendingTrades(Trade, roomId, new Date(), session);
      settings = { roomId, tradeWindowOpen: room.tradeWindowOpen, allowCashTrades: room.allowCashTrades, closedTradeCount };
    });
    req.app.get('io')?.to(roomId).emit('tradeSettingsUpdated', settings);
    if (settings.closedTradeCount) {
      req.app.get('io')?.to(roomId).emit('tradeUpdated', {
        roomId,
        trade: null,
        message: `${settings.closedTradeCount} pending trade proposal${settings.closedTradeCount === 1 ? ' was' : 's were'} closed with the market.`
      });
    }
    return res.json(settings);
  } catch (error) { return res.status(error.statusCode || 500).json({ message: error.message || 'Could not update trade settings.' }); }
  finally { await session?.endSession(); }
};

exports.cancelTrade = async (req, res) => {
  try {
    const roomId = clean(req.body.roomId);
    const teamName = clean(req.roomMembership?.teamName);
    const trade = await Trade.findOneAndUpdate(
      { _id: req.params.tradeId, roomId, fromTeam: teamName, status: 'pending' },
      { $set: { status: 'cancelled', respondedAt: new Date() } },
      { new: true }
    );
    if (!trade) return res.status(409).json({ message: 'This pending trade cannot be cancelled.' });
    emitTrade(req, roomId, trade.toObject(), `Trade proposal from ${teamName} was cancelled.`);
    return res.json({ message: 'Trade proposal cancelled.', trade });
  } catch (_error) { return res.status(500).json({ message: 'Could not cancel the trade.' }); }
};
