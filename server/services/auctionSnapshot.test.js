import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const mongoose = require('mongoose');
const AuctionState = require('../models/AuctionState');
const { publicAuctionSnapshot, startAuctionSnapshotPublisher } = require('./auctionSnapshot');
const { withRoomResolutionLease, assertResolutionFence, ExpiredResolutionLeaseError } = require('./roomResolutionLease');

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('persisted auction snapshots', () => {
  it('increments the revision in the same database update', async () => {
    const query = AuctionState.findOneAndUpdate({ roomId: 'ROOM01' }, { $set: { currentBid: 2000000 } });
    await new Promise((resolve, reject) => AuctionState.schema.s.hooks.execPre('findOneAndUpdate', query, error => error ? reject(error) : resolve()));
    expect(query.getUpdate().$inc.stateRevision).toBe(1);
    expect(query.getUpdate().$set.currentBid).toBe(2000000);
  });
  it('includes the authoritative deadline and revision without changing room state', () => {
    const state = { roomId: 'ROOM01', stateRevision: 7, activePlayerId: 'p1', currentBid: 2000000,
      leadingTeam: 'A', deadlineAt: new Date('2026-01-01T00:00:06Z'), timerStatus: 'ACTIVE',
      thinkTimeUses: [{ playerId: 'p1', teamName: 'A' }, { playerId: 'p2', teamName: 'B' }] };
    const result = publicAuctionSnapshot(state, { _id: 'p1' }, 123);
    expect(result).toMatchObject({ roomId: 'ROOM01', revision: 7, currentBid: 2000000,
      deadlineAt: '2026-01-01T00:00:06.000Z', serverNow: 123, thinkTimeUses: ['A'] });
  });
  it('publishes shared database changes to each instance’s own rooms', async () => {
    vi.useFakeTimers();
    let states = [{ roomId: 'ROOM01', stateRevision: 1, activePlayerId: null, currentBid: 0 },
      { roomId: 'ROOM02', stateRevision: 3, activePlayerId: null, currentBid: 0 }];
    vi.spyOn(AuctionState, 'find').mockImplementation(filter => ({
      select() { return this; },
      lean: async () => states.filter(state => filter.roomId.$in.includes(state.roomId))
    }));
    const instance = ids => {
      const emit = vi.fn();
      return { emit, io: { sockets: { adapter: { rooms: new Map(ids.map(id => [id, new Set(['socket'])])) } },
        to: roomId => ({ emit: (event, data) => emit(roomId, event, data) }) } };
    };
    const a = instance(['ROOM01']), b = instance(['ROOM01', 'ROOM02']);
    const stopA = startAuctionSnapshotPublisher(a.io, x => x);
    const stopB = startAuctionSnapshotPublisher(b.io, x => x);
    try {
      await vi.advanceTimersByTimeAsync(1000);
      states = [{ ...states[0], stateRevision: 2, currentBid: 2000000 }, states[1]];
      await vi.advanceTimersByTimeAsync(1000);
      expect(a.emit.mock.calls.every(([id]) => id === 'ROOM01')).toBe(true);
      expect(b.emit.mock.calls.some(([id, , data]) => id === 'ROOM01' && data.revision === 2)).toBe(true);
      expect(b.emit.mock.calls.filter(([id]) => id === 'ROOM02').every(([, , d]) => d.currentBid === 0)).toBe(true);
    } finally { stopA(); stopB(); }
  });
  it('sends again to new connections without broadcasting unchanged state every poll', async () => {
    vi.useFakeTimers();
    const members = new Set(['socket-1']);
    vi.spyOn(AuctionState, 'find').mockReturnValue({
      select() { return this; },
      lean: async () => [{ roomId: 'ROOM01', stateRevision: 2, activePlayerId: null }]
    });
    const emit = vi.fn();
    const io = { sockets: { adapter: { rooms: new Map([['ROOM01', members]]) } },
      to: () => ({ emit }) };
    const stop = startAuctionSnapshotPublisher(io, x => x);
    try {
      await vi.advanceTimersByTimeAsync(3000);
      expect(emit).toHaveBeenCalledTimes(1);
      members.add('socket-2');
      await vi.advanceTimersByTimeAsync(1000);
      expect(emit).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(10000);
      expect(emit).toHaveBeenCalledTimes(3);
    } finally { stop(); }
  });
});

describe('room resolution lease', () => {
  it('runs nested recovery under the same lease and releases it', async () => {
    const Lease = mongoose.model('RoomResolutionLease');
    const acquire = vi.spyOn(Lease, 'findOneAndUpdate').mockResolvedValue({ token: 1 });
    const release = vi.spyOn(Lease, 'updateOne').mockResolvedValue({ matchedCount: 1 });
    try {
      const result = await withRoomResolutionLease('ROOM01', () => withRoomResolutionLease('ROOM01', async () => 'done'));
      expect(result).toBe('done');
      expect(acquire).toHaveBeenCalledOnce();
      expect(release).toHaveBeenCalledOnce();
    } finally { acquire.mockRestore(); release.mockRestore(); }
  });
  it('does not run work while another instance holds the lease', async () => {
    const Lease = mongoose.model('RoomResolutionLease');
    vi.spyOn(Lease, 'findOneAndUpdate').mockRejectedValue(Object.assign(new Error('occupied'), { code: 11000 }));
    const work = vi.fn();
    expect(await withRoomResolutionLease('ROOM01', work)).toBeNull();
    expect(work).not.toHaveBeenCalled();
  });
  it('rejects an older token after a later acquisition', async () => {
    const Lease = mongoose.model('RoomResolutionLease');
    let token = 0;
    vi.spyOn(Lease, 'findOneAndUpdate').mockImplementation(async () => ({ token: ++token }));
    vi.spyOn(Lease, 'updateOne').mockImplementation(async filter => ({
      matchedCount: filter.token === undefined || filter.token === token ? 1 : 0
    }));
    let resume, started;
    const ready = new Promise(resolve => { started = resolve; });
    const wait = new Promise(resolve => { resume = resolve; });
    const older = withRoomResolutionLease('ROOM01', async () => {
      started();
      await wait;
      await expect(assertResolutionFence({})).rejects.toBeInstanceOf(ExpiredResolutionLeaseError);
    });
    await ready;
    await withRoomResolutionLease('ROOM01', () => assertResolutionFence({}));
    resume();
    await older;
  });
});
