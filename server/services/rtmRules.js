function normalizeRtmConsumptionPolicy(value = process.env.RTM_CARD_CONSUMPTION_POLICY) {
  return String(value || 'ON_EXERCISE').trim().toUpperCase() === 'ON_MATCH' ? 'ON_MATCH' : 'ON_EXERCISE';
}

function shouldConsumeRtmCard({ decision, phase, policy } = {}) {
  const normalizedDecision = String(decision || '').trim().toUpperCase();
  if (normalizedDecision === 'MATCH') return true;
  if (normalizedDecision !== 'DECLINE' || phase === 'RTM_PENDING') return false;
  return normalizeRtmConsumptionPolicy(policy) === 'ON_EXERCISE';
}

module.exports = { normalizeRtmConsumptionPolicy, shouldConsumeRtmCard };
