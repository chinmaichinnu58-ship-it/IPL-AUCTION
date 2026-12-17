import { describe, expect, it, vi } from 'vitest';
import { getAuctionTimerSnapshot, publishAuctionTimer, subscribeAuctionTimer } from './auctionTimerStore';

describe('auction timer store', () => {
  it('updates only the subscribed room and avoids notifying for duplicate snapshots', () => {
    const roomId = `timer-test-${Math.random()}`;
    const listener = vi.fn();
    const unsubscribe = subscribeAuctionTimer(roomId, listener);

    const first = publishAuctionTimer(roomId, { timeLeft: 4, timerLimit: 6, isPaused: false });
    const repeated = publishAuctionTimer(roomId, { timeLeft: 4, timerLimit: 6, isPaused: false });

    expect(first).toEqual({ timeLeft: 4, timerLimit: 6, isPaused: false, deadlineAt: null });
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

    expect(getAuctionTimerSnapshot(roomId)).toEqual({ timeLeft: 0, timerLimit: 10, isPaused: true, deadlineAt: null });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('renders from the server deadline between socket updates and stops when paused', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T00:00:00.000Z'));
    const roomId = `timer-test-${Math.random()}`;
    const listener = vi.fn();
    const unsubscribe = subscribeAuctionTimer(roomId, listener);
    const serverNow = Date.now() + 2000;
    const deadlineAt = serverNow + 6000;

    publishAuctionTimer(roomId, { timeLeft: 6, timerLimit: 6, isPaused: false, deadlineAt, serverNow });
    vi.advanceTimersByTime(2100);
    expect(getAuctionTimerSnapshot(roomId).timeLeft).toBe(4);

    publishAuctionTimer(roomId, { isPaused: true, timeLeft: 4, deadlineAt: null });
    vi.advanceTimersByTime(3000);
    expect(getAuctionTimerSnapshot(roomId).timeLeft).toBe(4);

    unsubscribe();
    vi.useRealTimers();
  });
});
