const {
  RETENTION_RULES,
  validateRetentions
} = require("./RetentionRules");

function calculateRetentionBudget(players = []) {
  const validation = validateRetentions(players);

  if (!validation.valid) {
    return validation;
  }

  return {
    valid: true,
    startingPurse: RETENTION_RULES.STARTING_PURSE,
    cappedDeduction: validation.cappedCost,
    uncappedDeduction: validation.uncappedCost,
    totalDeduction: validation.totalDeduction,
    remainingPurse: validation.remainingPurse,
    directRetentions: validation.totalRetentions,
    remainingRtmCards: validation.remainingRtmCards
  };
}

module.exports = {
  calculateRetentionBudget
};
