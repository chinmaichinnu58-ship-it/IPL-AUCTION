function toDeadline(value) {
  if (value === null || value === undefined || value === '') return null;
  const deadline = value instanceof Date ? value.getTime() : Number(value);
  return Number.isFinite(deadline) ? deadline : null;
}

function secondsRemaining(deadlineAt, now = Date.now()) {
  const deadline = toDeadline(deadlineAt);
  if (deadline === null) return 0;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

function canActivateRtm(timeLeft, deadlineAt, now = Date.now()) {
  const deadline = toDeadline(deadlineAt);
  return Number(timeLeft) <= 0 && (deadline === null || deadline <= now);
}

function normalizeTimerLimit(value, fallback = 6) {
  const timerLimit = Number(value);
  return [5, 6, 10].includes(timerLimit) ? timerLimit : fallback;
}

// Timer preference applies to the next countdown. Keep the active deadline and
// its displayed limit intact so changing settings cannot restart a live lot.
function configureNextTimer(room, requestedLimit) {
  const timerLimit = Number(requestedLimit);
  if (!room || ![5, 6, 10].includes(timerLimit)) return null;
  room.nextTimerLimit = timerLimit;
  return timerLimit;
}

module.exports = { secondsRemaining, canActivateRtm, normalizeTimerLimit, configureNextTimer };
