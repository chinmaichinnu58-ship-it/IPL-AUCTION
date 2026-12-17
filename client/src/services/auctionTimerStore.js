const DEFAULT_TIMER = Object.freeze({ timeLeft: 6, timerLimit: 6, isPaused: false, deadlineAt: null });
const snapshots = new Map();
const listeners = new Map();
const countdowns = new Map();
const serverOffsets = new Map();

function normalizeDeadline(value) {
  if (value === null || value === undefined || value === '') return null;
  const deadline = value instanceof Date ? value.getTime() : (Number(value) || Date.parse(value));
  return Number.isFinite(deadline) ? deadline : null;
}

function stopCountdown(key) {
  const interval = countdowns.get(key);
  if (interval) clearInterval(interval);
  countdowns.delete(key);
}

function startCountdown(key, deadlineAt, serverOffsetMs) {
  stopCountdown(key);
  if (deadlineAt === null) return;
  const tick = () => {
    const previous = getAuctionTimerSnapshot(key);
    if (previous.isPaused || previous.deadlineAt !== deadlineAt) {
      stopCountdown(key);
      return;
    }
    const timeLeft = Math.max(0, Math.ceil((deadlineAt - (Date.now() + serverOffsetMs)) / 1000));
    if (timeLeft === previous.timeLeft) return;
    const next = { ...previous, timeLeft };
    snapshots.set(key, next);
    listeners.get(key)?.forEach(listener => listener());
    if (timeLeft === 0) stopCountdown(key);
  };
  tick();
  if (getAuctionTimerSnapshot(key).timeLeft > 0) countdowns.set(key, setInterval(tick, 100));
}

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
    if (roomListeners.size === 0) {
      listeners.delete(key);
      stopCountdown(key);
      serverOffsets.delete(key);
    }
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
    isPaused: typeof nextValues.isPaused === 'boolean' ? nextValues.isPaused : previous.isPaused,
    deadlineAt: Object.hasOwn(nextValues, 'deadlineAt') ? normalizeDeadline(nextValues.deadlineAt) : previous.deadlineAt
  };

  if (Number.isFinite(Number(nextValues.serverNow))) {
    serverOffsets.set(key, Number(nextValues.serverNow) - Date.now());
  }
  const serverOffsetMs = serverOffsets.get(key) || 0;

  if (
    previous.timeLeft === next.timeLeft &&
    previous.timerLimit === next.timerLimit &&
    previous.isPaused === next.isPaused &&
    previous.deadlineAt === next.deadlineAt
  ) return previous;

  snapshots.set(key, next);
  listeners.get(key)?.forEach(listener => listener());
  if (next.isPaused || next.timeLeft <= 0 || next.deadlineAt === null) {
    stopCountdown(key);
  } else {
    startCountdown(key, next.deadlineAt, serverOffsetMs);
  }
  return next;
}
