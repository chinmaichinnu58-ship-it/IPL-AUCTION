function remainingRTMSeconds(deadlineAt, now = Date.now()) {
  return Math.max(0, Math.ceil((deadlineAt - now) / 1000));
}

function legacyRTMDeadline(timeLeft, now = Date.now()) {
  return now + Math.max(0, Number(timeLeft) || 0) * 1000;
}

module.exports = { remainingRTMSeconds, legacyRTMDeadline };
