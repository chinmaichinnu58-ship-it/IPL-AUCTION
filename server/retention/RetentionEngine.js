const {
  validateRetentions
} = require("./RetentionRules");

const {
  calculateRetentionBudget
} = require("./RetentionBudgetManager");

const {
  analyzeRetentions
} = require("./RetentionAnalyzer");

function processRetentions(players = []) {
  const validation = validateRetentions(players);

  if (!validation.valid) {
    return validation;
  }

  const budget = calculateRetentionBudget(players);
  const analysis = analyzeRetentions(players);

  return {
    success: true,
    retentions: players,
    budget,
    analysis
  };
}

module.exports = {
  processRetentions
};
