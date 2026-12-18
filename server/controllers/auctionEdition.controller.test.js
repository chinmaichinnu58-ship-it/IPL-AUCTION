import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const controller = require('./auction.controller.js');
const AuctionRoom = require('../models/AuctionRoom.js');
const AuctionState = require('../models/AuctionState.js');
const Team = require('../models/Team.js');
const PlayerStats = require('../models/PlayerStats.js');
const CareerStats = require('../models/CareerStats.js');
const SoldPlayer = require('../models/SoldPlayer.js');
const UnsoldPlayer = require('../models/UnsoldPlayer.js');
const auctionEdition = require('../services/auctionEdition.js');
const mongoose = require('mongoose');

function mockResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

describe('auction edition room APIs with mocked persistence', () => {
  let roomDoc;
  let stateDoc;
  let stateUpdates;

  beforeEach(() => {
    roomDoc = null;
    stateDoc = null;
    stateUpdates = [];
    vi.spyOn(AuctionState, 'exists').mockResolvedValue(false);
    vi.spyOn(AuctionRoom, 'exists').mockResolvedValue(false);
    vi.spyOn(AuctionRoom, 'create').mockImplementation(async data => (roomDoc = { ...data }));
    vi.spyOn(AuctionRoom, 'findOne').mockImplementation(async () => roomDoc);
    vi.spyOn(AuctionState, 'create').mockImplementation(async data => (stateDoc = { ...data }));
    vi.spyOn(AuctionState, 'findOne').mockImplementation(async () => stateDoc);
    vi.spyOn(AuctionState, 'updateOne').mockImplementation(async (_query, update) => { stateUpdates.push(update); return {}; });
    vi.spyOn(AuctionState, 'findOneAndUpdate').mockResolvedValue({});
    vi.spyOn(Team, 'create').mockResolvedValue({});
    vi.spyOn(Team, 'find').mockResolvedValue([]);
    vi.spyOn(PlayerStats, 'find').mockReturnValue({ lean: async () => [] });
    vi.spyOn(CareerStats, 'find').mockReturnValue({ lean: async () => [] });
    vi.spyOn(SoldPlayer, 'countDocuments').mockResolvedValue(0);
    vi.spyOn(UnsoldPlayer, 'countDocuments').mockResolvedValue(0);
    vi.spyOn(UnsoldPlayer, 'distinct').mockResolvedValue([]);
  });

  afterEach(() => vi.restoreAllMocks());

  it('creates a 2025 mega room with its original edition and no 2026 queue', async () => {
    const res = mockResponse();
    await controller.startNewAuction({ body: {
      edition: '2025-mega', auctionType: 'mega', retentionMode: 'OFFICIAL_2025',
      hostTeam: 'RCB', managerName: 'Host'
    } }, res);

    expect(res.statusCode).toBe(200);
    expect(roomDoc.edition).toBe('2025-mega');
    expect(roomDoc.auctionType).toBe('mega');
    expect(stateUpdates.some(update => update.$set?.catalogQueue)).toBe(false);
  });

  it('creates and restores a 2026 mini room from its serial-based catalog queue', async () => {
    const res = mockResponse();
    await controller.startNewAuction({ body: {
      edition: '2026-mini', auctionType: 'mini', miniPursePolicy: '125cr-minus-retained', hostTeam: 'RCB', managerName: 'Host'
    } }, res);

    expect(res.statusCode).toBe(200);
    expect(roomDoc.edition).toBe('2026-mini');
    expect(roomDoc.miniPursePolicy).toBe('125cr-minus-retained');
    expect(roomDoc.auctionType).toBe('mini');
    expect(Team.create).toHaveBeenCalledTimes(10);
    const rcbRetainedCost = auctionEdition.get2026RetainedByTeam().RCB
      .reduce((sum, player) => sum + auctionEdition.salaryCroresToRupees(player.salaryCrores), 0);
    expect(Team.create.mock.calls[0][0]).toMatchObject({
      edition: '2026-mini', purse: 1_250_000_000 - rcbRetainedCost,
      retentionCost: rcbRetainedCost, rtmCardsRemaining: 0, retentionConfirmed: true
    });
    expect(Team.create.mock.calls[0][0].retainedPlayers.length).toBeGreaterThan(0);
    const creationOrder = ['RCB', 'MI', 'CSK', 'KKR', 'GT', 'RR', 'SRH', 'LSG', 'PBKS', 'DC'];
    creationOrder.forEach((teamCode, index) => {
      const retainedCost = auctionEdition.get2026RetainedByTeam()[teamCode]
        .reduce((sum, player) => sum + auctionEdition.salaryCroresToRupees(player.salaryCrores), 0);
      expect(Team.create.mock.calls[index][0]).toMatchObject({
        teamName: teamCode,
        purse: 1_250_000_000 - retainedCost,
        retentionCost: retainedCost
      });
    });
    const queueWrite = stateUpdates.find(update => update.$set?.catalogQueue);
    expect(queueWrite.$set.catalogQueue).toEqual(Array.from({ length: 350 }, (_, index) => index + 1));
  });

  it('refuses 2026 room creation until retained-salary purse treatment is explicitly selected', async () => {
    const res = mockResponse();
    await controller.startNewAuction({ body: {
      edition: '2026-mini', auctionType: 'mini', hostTeam: 'RCB', managerName: 'Host'
    } }, res);

    expect(res.statusCode).toBe(409);
    expect(res.body.message).toMatch(/₹125 Cr purse/i);
    expect(AuctionRoom.create).not.toHaveBeenCalled();
  });

  it('returns the stored edition when a manager claims a franchise', async () => {
    roomDoc = {
      roomCode: 'ABC123', auctionType: 'mini', edition: '2026-mini',
      teams: [{ teamName: 'RCB', userId: '', userType: 'MANAGER' }]
    };
    vi.spyOn(Team, 'findOne').mockResolvedValue({ roomId: 'ABC123', teamName: 'RCB' });
    vi.spyOn(AuctionRoom, 'findOneAndUpdate').mockResolvedValue({ ...roomDoc, teams: [{ teamName: 'RCB', userId: 'Manager' }] });

    const res = mockResponse();
    await controller.claimTeam({ body: { roomId: 'ABC123', teamName: 'RCB', managerName: 'Manager' }, get: () => '' }, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.edition).toBe('2026-mini');
  });

  it('does not allow a new manager to claim a franchise after the auction starts', async () => {
    roomDoc = {
      roomCode: 'ABC123', auctionType: 'mini', edition: '2026-mini', auctionStatus: 'IN_PROGRESS',
      teams: [{ teamName: 'RCB', userId: '', userType: 'MANAGER' }]
    };
    const res = mockResponse();
    await controller.claimTeam({ body: { roomId: 'ABC123', teamName: 'RCB', managerName: 'Manager' }, get: () => '' }, res);
    expect(res.statusCode).toBe(409);
    expect(res.body.message).toMatch(/already started/i);
  });

  it('publishes the next 2026 catalog player with its serial metadata after an auction action', async () => {
    const Lease = mongoose.model('RoomResolutionLease');
    vi.spyOn(Lease, 'findOneAndUpdate').mockResolvedValue({ token: 1 });
    vi.spyOn(Lease, 'updateOne').mockResolvedValue({ matchedCount: 1 });
    vi.spyOn(mongoose, 'startSession').mockResolvedValue({
      withTransaction: async work => work(), endSession: async () => {}
    });
    const created = mockResponse();
    await controller.startNewAuction({ body: {
      edition: '2026-mini', auctionType: 'mini', miniPursePolicy: '125cr-minus-retained', hostTeam: 'RCB', managerName: 'Host'
    } }, created);
    vi.spyOn(UnsoldPlayer, 'findOne').mockReturnValue({ session: async () => null });
    vi.spyOn(UnsoldPlayer, 'create').mockImplementation(async data => [{ _id: 'unsold-1', ...data[0] }]);
    let published;
    const app = { get: () => (_roomId, payload) => { published = payload; } };
    const res = mockResponse();

    await controller.markUnsold({
  body: { roomId: created.body.roomId },
  app,
  roomMembership: { userType: 'HOST' }
}, res);

    expect(res.statusCode).toBe(200);
    expect(published.nextPlayer).toMatchObject({
      serialNumber: 2,
      catalogId: 2,
      name: 'Jake Fraser-McGurk',
      setCode: 'BA1'
    });
  });
});
