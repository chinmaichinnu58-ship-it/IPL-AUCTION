import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
const require = createRequire(import.meta.url);
const mongoose = require('mongoose');
const AuctionRoom = require('../models/AuctionRoom');
const AuctionState = require('../models/AuctionState');
const Team = require('../models/Team');
const SoldPlayer = require('../models/SoldPlayer');
const { roomStates, markSold } = require('../controllers/auction.controller');
const { get2026AuctionPlayers } = require('./auctionEdition');
const uri = process.env.AUCTION_TEST_MONGO_URI;
const dbName = 'auction_phase7_test_' + randomUUID().replaceAll('-', '');

describe.skipIf(!uri)('isolated sale settlement', () => {
  const rooms = [];
  beforeAll(async () => {
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10000 });
    await Promise.all([AuctionRoom.init(), AuctionState.init(), Team.init(), SoldPlayer.init()]);
  }, 30000);
  afterAll(async () => {
    for (const room of rooms) delete roomStates[room];
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  async function seed() {
    const roomId = randomUUID().toUpperCase();
    rooms.push(roomId);
    const player = get2026AuctionPlayers().find(p => p.country && p.country !== 'India');
    await AuctionRoom.create({ roomCode: roomId, edition: '2026-mini', auctionType: 'mini' });
    await Team.create({ roomId, teamName: 'A', purse: 100000000 });
    await AuctionState.create({ roomId, auctionType: 'mini', auctionStarted: true,
      activePlayerId: player._id, currentBid: 2000000, leadingTeam: 'A',
      timerStatus: 'EXPIRING', deadlineAt: null, catalogQueue: [player.serialNumber] });
    roomStates[roomId] = { players: [player], edition: '2026-mini', auctionType: 'mini',
      currentIndex: 0, unsoldCurrentIndex: 0, auctionStarted: true, isPaused: false,
      currentBid: 2000000, leadingTeam: 'A', timerStatus: 'EXPIRING' };
    return { roomId, player };
  }
  async function sell(roomId, player) {
    const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
    await markSold({ body: { roomId, playerId: player._id, teamName: 'A', amount: 2000000 },
      app: { get: () => undefined } }, res);
    return res;
  }
  it('commits one sale, one purse deduction and one squad entry', async () => {
    const { roomId, player } = await seed();
    expect((await sell(roomId, player)).code).toBe(200);
    await sell(roomId, player);
    const team = await Team.findOne({ roomId, teamName: 'A' }).lean();
    expect(team.purse).toBe(98000000);
    expect(team.squad).toHaveLength(1);
    expect(team.overseasCount).toBe(1);
    expect(await SoldPlayer.countDocuments({ roomId })).toBe(1);
  }, 30000);
  it('rolls back the sale record and purse when the team save fails', async () => {
    const { roomId, player } = await seed();
    const save = vi.spyOn(Team.prototype, 'save').mockRejectedValue(new Error('simulated sale failure'));
    try { expect((await sell(roomId, player)).code).toBe(500); }
    finally { save.mockRestore(); }
    const team = await Team.findOne({ roomId, teamName: 'A' }).lean();
    expect(team.purse).toBe(100000000);
    expect(team.squad).toHaveLength(0);
    expect(await SoldPlayer.countDocuments({ roomId })).toBe(0);
    expect((await AuctionState.findOne({ roomId }).lean()).timerStatus).toBe('EXPIRING');
  }, 30000);
  it('recovers a committed sale after queue advancement fails without charging twice', async () => {
    const { roomId, player } = await seed();
    const original = AuctionState.findOneAndUpdate;
    let interrupted = false;
    const update = vi.spyOn(AuctionState, 'findOneAndUpdate').mockImplementation(function (filter, change, ...rest) {
      if (!interrupted && filter.roomId === roomId && change?.$set?.currentIndex === 1) {
        interrupted = true;
        return Promise.reject(new Error('simulated queue interruption'));
      }
      return original.call(this, filter, change, ...rest);
    });
    try { expect((await sell(roomId, player)).code).toBe(500); }
    finally { update.mockRestore(); }
    expect(interrupted).toBe(true);
    expect(await SoldPlayer.countDocuments({ roomId })).toBe(1);
    // Rehydrate the pre-advance queue as a restarted process would.
    roomStates[roomId].currentIndex = 0;
    await AuctionState.updateOne({ roomId }, { $set: { timerStatus: 'EXPIRING' } });
    expect((await sell(roomId, player)).code).toBe(200);
    const team = await Team.findOne({ roomId, teamName: 'A' }).lean();
    expect(team.purse).toBe(98000000);
    expect(team.squad).toHaveLength(1);
    expect(await SoldPlayer.countDocuments({ roomId })).toBe(1);
    expect((await AuctionState.findOne({ roomId }).lean()).currentIndex).toBe(1);
  }, 30000);
});
