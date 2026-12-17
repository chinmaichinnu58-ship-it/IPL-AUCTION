const mongoose = require('mongoose');
const Trade = require('../models/Trade');
const Team = require('../models/Team');
const AuctionRoom = require('../models/AuctionRoom');
const { cancelPendingTrades } = require('../services/tradeLifecycle');

const clean = value => typeof value === 'string' ? value.trim() : '';
const cleanPlayers = value => Array.isArray(value) ? [...new Set(value.map(clean).filter(Boolean))] : [];
const sameName = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();
const playerIndex = (squad, name) => (squad || []).findIndex(p => sameName(p?.playerName || p?.name, name));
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
    const cashFromSender = toNumber(req.body.cashFromSender);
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
    if (offeredPlayers.some(p => requestedPlayers.some(q => sameName(p, q)))) return res.status(400).json({ message: 'The same player cannot be included on both sides.' });

    const [sender, receiver] = await Promise.all([
      Team.findOne({ roomId, teamName: fromTeam }), Team.findOne({ roomId, teamName: toTeam })
    ]);
    if (!sender || !receiver) return res.status(404).json({ message: 'One or both teams were not found in this room.' });
    if ((sender.exitStatus && sender.exitStatus !== 'ACTIVE') || (receiver.exitStatus && receiver.exitStatus !== 'ACTIVE')) return res.status(409).json({ message: 'Trades involving a franchise in exit are frozen.' });
    if (toNumber(sender.purse) < cashFromSender) return res.status(400).json({ message: 'Your team does not have enough purse for this cash offer.' });
    if (offeredPlayers.some(p => playerIndex(sender.squad, p) < 0) || requestedPlayers.some(p => playerIndex(receiver.squad, p) < 0)) {
      return res.status(400).json({ message: 'Every selected player must currently belong to the correct team.' });
    }

    // Every click creates its own proposal. Identical offers can be sent again after review.
    const trade = await Trade.create({ roomId, fromTeam, toTeam, offeredPlayers, requestedPlayers, cashFromSender });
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
      const [from, to] = await Promise.all([
        Team.findOne({ roomId, teamName: trade.fromTeam }).session(session),
        Team.findOne({ roomId, teamName: trade.toTeam }).session(session)
      ]);
      if (!from || !to) throw Object.assign(new Error('Team data not found.'), { statusCode: 404 });
      if ((from.exitStatus && from.exitStatus !== 'ACTIVE') || (to.exitStatus && to.exitStatus !== 'ACTIVE')) throw Object.assign(new Error('Trades involving a franchise in exit are frozen.'), { statusCode: 409 });
      const offeredPlayers = Array.isArray(trade.offeredPlayers) ? trade.offeredPlayers : (trade.offeredPlayer ? [trade.offeredPlayer] : []);
      const requestedPlayers = Array.isArray(trade.requestedPlayers) ? trade.requestedPlayers : (trade.requestedPlayer ? [trade.requestedPlayer] : []);
      const cash = toNumber(trade.cashFromSender);
      if (toNumber(from.purse) < cash) throw Object.assign(new Error('The proposing team no longer has enough purse for this offer.'), { statusCode: 409 });
      const offeredIndices = offeredPlayers.map(p => playerIndex(from.squad, p));
      const requestedIndices = requestedPlayers.map(p => playerIndex(to.squad, p));
      if (offeredIndices.some(i => i < 0) || requestedIndices.some(i => i < 0)) throw Object.assign(new Error('A selected player has moved teams since this proposal. The trade cannot be completed.'), { statusCode: 409 });
      const senderFinalCount = (from.squad || []).length - offeredPlayers.length + requestedPlayers.length;
      const receiverFinalCount = (to.squad || []).length - requestedPlayers.length + offeredPlayers.length;
      if (senderFinalCount > (from.maxSquadSize || 25) || receiverFinalCount > (to.maxSquadSize || 25)) throw Object.assign(new Error('This trade would exceed a team squad limit.'), { statusCode: 409 });

      const offered = offeredIndices.map(i => from.squad[i].toObject ? from.squad[i].toObject() : { ...from.squad[i] });
      const requested = requestedIndices.map(i => to.squad[i].toObject ? to.squad[i].toObject() : { ...to.squad[i] });
      const offeredSet = new Set(offeredIndices), requestedSet = new Set(requestedIndices);
      from.squad = (from.squad || []).filter((_, i) => !offeredSet.has(i)).concat(requested);
      to.squad = (to.squad || []).filter((_, i) => !requestedSet.has(i)).concat(offered);
      from.purse = toNumber(from.purse) - cash;
      to.purse = toNumber(to.purse) + cash;
      await from.save({ session }); await to.save({ session });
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
