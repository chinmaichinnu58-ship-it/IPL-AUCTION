import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const mongoose = require('mongoose');
const Team = require('../models/Team');
const Trade = require('../models/Trade');
const AuctionRoom = require('../models/AuctionRoom');
const { respondToTrade, cancelTrade } = require('../controllers/trade.controller');
const { settleCustomRetention } = require('./retentionSettlement');
const uri = process.env.AUCTION_TEST_MONGO_URI;

describe.skipIf(!uri)('Phase 2 MongoDB transactions on an isolated replica set', () => {
  const dbName = 'auction_phase2_test_' + randomUUID().replaceAll('-', '');
  const player = (id, country = 'India') => ({ playerId: id, playerName: id, country });
  const seed = async () => {
    const roomId = randomUUID();
    await AuctionRoom.create({ roomCode: roomId, auctionType: 'mega', retentionMode: 'CUSTOM_2024', tradeWindowOpen: true, allowCashTrades: true });
    await Team.create([
      { roomId, teamName: 'A', purse: 100, squad: [player('a')] },
      { roomId, teamName: 'B', purse: 100, squad: [player('b', 'England')] }
    ]);
    const trade = await Trade.create({ roomId, fromTeam: 'A', toTeam: 'B', offeredPlayers: ['a'], requestedPlayers: ['b'], identityVersion: 1, cashFromSender: 10 });
    return { roomId, trade };
  };
  const response = () => ({
    code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; }
  });
  const request = (roomId, trade, action = 'accept') => ({
    body: { roomId, teamName: 'B', action }, params: { tradeId: String(trade._id) },
    roomMembership: { teamName: 'B' }, app: { get: () => null }
  });
  beforeAll(async () => {
    await mongoose.connect(uri, { dbName });
    await Promise.all([Team.init(), Trade.init(), AuctionRoom.init()]);
  }, 30000);
  afterAll(async () => {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  it('settles concurrent approvals once with correct counters and purses', async () => {
    const { roomId, trade } = await seed();
    const responses = [response(), response()];
    await Promise.all(responses.map(res => respondToTrade(request(roomId, trade), res)));
    expect(responses.map(r => r.code).sort()).toEqual([200, 409]);
    const [a, b] = await Promise.all(['A', 'B'].map(teamName => Team.findOne({ roomId, teamName }).lean()));
    expect([a.purse, b.purse]).toEqual([90, 110]);
    expect([a.indianCount, a.overseasCount, b.indianCount, b.overseasCount]).toEqual([0, 1, 1, 0]);
    expect([a.squad[0].playerId, b.squad[0].playerId]).toEqual(['b', 'a']);
  });
  it('leaves squads unchanged for rejection and cancellation', async () => {
    const { roomId, trade } = await seed();
    await respondToTrade(request(roomId, trade, 'reject'), response());
    expect((await Team.findOne({ roomId, teamName: 'A' }).lean()).squad[0].playerId).toBe('a');
    const pending = await Trade.create({ roomId, fromTeam: 'A', toTeam: 'B', identityVersion: 1 });
    await cancelTrade({ ...request(roomId, pending), roomMembership: { teamName: 'A' } }, response());
    expect((await Trade.findById(pending._id).lean()).status).toBe('cancelled');
  });
  it('rolls back both squads when the second save fails', async () => {
    const { roomId, trade } = await seed();
    const original = Team.prototype.save;
    let calls = 0;
    const save = vi.spyOn(Team.prototype, 'save').mockImplementation(function (...args) {
      if (++calls === 2) return Promise.reject(new Error('simulated database failure'));
      return original.apply(this, args);
    });
    try { await respondToTrade(request(roomId, trade), response()); } finally { save.mockRestore(); }
    expect((await Team.findOne({ roomId, teamName: 'A' }).lean()).squad[0].playerId).toBe('a');
    expect((await Trade.findById(trade._id).lean()).status).toBe('pending');
  });
  it('retries retention without deducting twice and rejects competing ownership', async () => {
    const roomId = randomUUID();
    await AuctionRoom.create({ roomCode: roomId, auctionType: 'mega', retentionMode: 'CUSTOM_2024' });
    await Team.create(['A', 'B'].map(teamName => ({ roomId, teamName, purse: 1200000000 })));
    const players = [{ name: 'Retained Player', country: 'India', cappedStatus: 'Capped' }];
    await Promise.all([settleCustomRetention(roomId, 'A', players), settleCustomRetention(roomId, 'A', players)]);
    const a = await Team.findOne({ roomId, teamName: 'A' }).lean();
    expect(a.purse).toBe(1020000000);
    expect(a.squad).toHaveLength(1);
    await expect(settleCustomRetention(roomId, 'B', players)).rejects.toThrow(/already owned/i);
  });
  it('rolls back retention revision and purse when the team save fails', async () => {
    const roomId = randomUUID();
    await AuctionRoom.create({ roomCode: roomId, auctionType: 'mega', retentionMode: 'CUSTOM_2024' });
    await Team.create({ roomId, teamName: 'A', purse: 1200000000 });
    const before = await AuctionRoom.findOne({ roomCode: roomId }).lean();
    const save = vi.spyOn(Team.prototype, 'save').mockRejectedValue(new Error('simulated retention failure'));
    try {
      await expect(settleCustomRetention(roomId, 'A', [
        { name: 'Retained Player', country: 'India', cappedStatus: 'Capped' }
      ])).rejects.toThrow('simulated retention failure');
    } finally { save.mockRestore(); }
    const after = await AuctionRoom.findOne({ roomCode: roomId }).lean();
    const team = await Team.findOne({ roomId, teamName: 'A' }).lean();
    expect(after.retentionRevision).toBe(before.retentionRevision);
    expect(team.purse).toBe(1200000000);
    expect(team.squad).toHaveLength(0);
  });
});
