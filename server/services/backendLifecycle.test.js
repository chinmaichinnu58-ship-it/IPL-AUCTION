import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { databaseReady, requestLog } = require('./backendLifecycle');
const { createBackgroundJobs } = require('./backgroundJobs');
const mongoose = require('mongoose');
const { withRoomResolutionLease, stopAcceptingResolutions, drainResolutions } = require('./roomResolutionLease');

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('backend lifecycle', () => {
  it('reports database readiness only after a successful ping', async () => {
    expect(await databaseReady({ readyState: 0 })).toBe(false);
    expect(await databaseReady({ readyState: 1, db: { command: async () => ({ ok: 1 }) } })).toBe(true);
    expect(await databaseReady({ readyState: 1, db: { command: async () => { throw new Error('offline'); } } })).toBe(false);
  });
  it('bounds a stalled database ping', async () => {
    vi.useFakeTimers();
    const ready = databaseReady({ readyState: 1, db: { command: () => new Promise(() => {}) } }, 100);
    await vi.advanceTimersByTimeAsync(100);
    expect(await ready).toBe(false);
  });
  it('requires a transaction-capable topology when requested', async () => {
    const connection = topology => ({ readyState: 1, db: { command: async command => command.hello ? topology : { ok: 1 } } });
    expect(await databaseReady(connection({}), 1500, true)).toBe(false);
    expect(await databaseReady(connection({ setName: 'rs0', logicalSessionTimeoutMinutes: 30 }), 1500, true)).toBe(true);
    expect(await databaseReady(connection({ msg: 'isdbgrid', logicalSessionTimeoutMinutes: 30 }), 1500, true)).toBe(true);
  });
  it('logs completed requests without query strings', () => {
    const write = vi.spyOn(console, 'info').mockImplementation(() => {});
    const res = new EventEmitter();
    res.statusCode = 200;
    const next = vi.fn();
    requestLog({ method: 'GET', route: { path: '/players/:id' } }, res, next);
    res.emit('finish');
    expect(next).toHaveBeenCalledOnce();
    expect(JSON.parse(write.mock.calls[0][0])).toMatchObject({
      event: 'http.request', method: 'GET', route: '/players/:id', status: 200
    });
  });
  it('cancels scheduled jobs and waits for work already running', async () => {
    vi.useFakeTimers();
    const jobs = createBackgroundJobs();
    const scheduled = vi.fn();
    let finish;
    const running = jobs.run(() => new Promise(resolve => { finish = resolve; }));
    await Promise.resolve();
    jobs.schedule(scheduled, 100);
    jobs.stop();
    const drained = jobs.drain();
    await vi.advanceTimersByTimeAsync(200);
    expect(scheduled).not.toHaveBeenCalled();
    finish('done');
    await drained;
    expect(await running).toBe('done');
    expect(await jobs.run(scheduled)).toBeUndefined();
  });
  it('drains an active resolution and declines new work', async () => {
    const Lease = mongoose.model('RoomResolutionLease');
    vi.spyOn(Lease, 'findOneAndUpdate').mockResolvedValue({ token: 1 });
    vi.spyOn(Lease, 'updateOne').mockResolvedValue({ matchedCount: 1 });
    let start, finish;
    const started = new Promise(resolve => { start = resolve; });
    const wait = new Promise(resolve => { finish = resolve; });
    const work = withRoomResolutionLease('ROOM01', async () => { start(); await wait; return 'done'; });
    await started;
    stopAcceptingResolutions();
    expect(await withRoomResolutionLease('ROOM02', async () => 'unexpected')).toBeNull();
    const drained = drainResolutions();
    finish();
    await drained;
    expect(await work).toBe('done');
  });
});
