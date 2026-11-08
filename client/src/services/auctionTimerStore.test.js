import { describe, expect, it, vi } from 'vitest';
import { getAuctionTimerSnapshot, publishAuctionTimer, subscribeAuctionTimer } from './auctionTimerStore';

describe('auction timer store', () => {
  it('updates only the subscribed room and avoids notifying for duplicate snapshots', () => {
    const roomId = `timer-test-${Math.random()}`;
    const listener = vi.fn();
    const unsubscribe = subscribeAuctionTimer(roomId, listener);

    const first = publishAuctionTimer(roomId, { timeLeft: 4, timerLimit: 6, isPaused: false });
    const repeated = publishAuctionTimer(roomId, { timeLeft: 4, timerLimit: 6, isPaused: false });

    expect(first).toEqual({ timeLeft: 4, timerLimit: 6, isPaused: false });
    expect(repeated).toBe(first);
    expect(getAuctionTimerSnapshot(roomId)).toBe(first);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getAuctionTimerSnapshot(`${roomId}-other`).timeLeft).toBe(6);

    unsubscribe();
  });

  it('normalizes countdown values and publishes pause changes', () => {
    const roomId = `timer-test-${Math.random()}`;
    const listener = vi.fn();
    const unsubscribe = subscribeAuctionTimer(roomId, listener);

    publishAuctionTimer(roomId, { timeLeft: -1, timerLimit: 10, isPaused: true });

    expect(getAuctionTimerSnapshot(roomId)).toEqual({ timeLeft: 0, timerLimit: 10, isPaused: true });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});
