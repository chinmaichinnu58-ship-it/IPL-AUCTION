import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { RoomConnectionTracker } = require('./roomConnectionTracker.js');

describe('room connection tracking', () => {
  it('counts unique connected franchises including the host', () => {
    const tracker = new RoomConnectionTracker();
    for (let i = 0; i < 9; i++) tracker.join('R123', `T${i}`, 'MANAGER', `socket-${i}`);
    tracker.join('R123', 'HOSTTEAM', 'HOST', 'socket-host');
    expect(tracker.snapshot('R123')).toEqual({
      count: 10,
      connectedList: ['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'HOSTTEAM'],
      hostOnline: true
    });
  });

  it('does not mark a reconnected franchise offline when the old socket disconnects', () => {
    const tracker = new RoomConnectionTracker();
    tracker.join('R123', 'RCB', 'MANAGER', 'old-socket');
    tracker.join('R123', 'RCB', 'MANAGER', 'new-socket');
    tracker.leave('R123', 'RCB', 'old-socket');
    expect(tracker.snapshot('R123')).toEqual({ count: 1, connectedList: ['RCB'], hostOnline: false });
    tracker.leave('R123', 'RCB', 'new-socket');
    expect(tracker.snapshot('R123').count).toBe(0);
  });


  it('keeps host presence accurate when a manager shares the same franchise and the host disconnects', () => {
    const tracker = new RoomConnectionTracker();
    tracker.join('R123', 'MI', 'HOST', 'host-socket');
    tracker.join('R123', 'MI', 'MANAGER', 'manager-socket');
    tracker.leave('R123', 'MI', 'host-socket');
    expect(tracker.snapshot('R123')).toEqual({
      count: 1,
      connectedList: ['MI'],
      hostOnline: false
    });
  });
});
