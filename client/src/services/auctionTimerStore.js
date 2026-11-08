const DEFAULT_TIMER = Object.freeze({ timeLeft: 6, timerLimit: 6, isPaused: false });
const snapshots = new Map();
const listeners = new Map();

export function getAuctionTimerSnapshot(roomId) {
  return snapshots.get(String(roomId || '')) || DEFAULT_TIMER;
}

export function subscribeAuctionTimer(roomId, listener) {
  const key = String(roomId || '');
  if (!key) return () => {};
  let roomListeners = listeners.get(key);
  if (!roomListeners) {
    roomListeners = new Set();
    listeners.set(key, roomListeners);
  }
  roomListeners.add(listener);
  return () => {
    roomListeners.delete(listener);
    if (roomListeners.size === 0) listeners.delete(key);
  };
}

export function publishAuctionTimer(roomId, nextValues = {}) {
  const key = String(roomId || '');
  if (!key) return DEFAULT_TIMER;

  const previous = getAuctionTimerSnapshot(key);
  const next = {
    timeLeft: Number.isFinite(Number(nextValues.timeLeft))
      ? Math.max(0, Math.floor(Number(nextValues.timeLeft)))
      : previous.timeLeft,
    timerLimit: Number.isFinite(Number(nextValues.timerLimit)) && Number(nextValues.timerLimit) > 0
      ? Number(nextValues.timerLimit)
      : previous.timerLimit,
    isPaused: typeof nextValues.isPaused === 'boolean' ? nextValues.isPaused : previous.isPaused
  };

  if (
    previous.timeLeft === next.timeLeft &&
    previous.timerLimit === next.timerLimit &&
    previous.isPaused === next.isPaused
  ) return previous;

  snapshots.set(key, next);
  listeners.get(key)?.forEach(listener => listener());
  return next;
}
