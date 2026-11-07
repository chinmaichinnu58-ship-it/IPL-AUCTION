const {
  calculateRetentionBudget
} = require("./RetentionBudgetManager");

function analyzeRetentions(players = []) {
  const budget = calculateRetentionBudget(players);

  if (!budget.valid) {
    return {
      valid: false,
      message: budget.message
    };
  }

  return {
    valid: true,
    summary: {
      totalPlayers: budget.directRetentions,
      cappedPlayers: players.filter(
        player => player.cappedStatus === "Capped"
      ).length,
      uncappedIndianPlayers: players.filter(
        player =>
          player.cappedStatus === "Uncapped" &&
          player.country === "India"
      ).length,
      retentionCost: budget.totalDeduction,
      remainingPurse: budget.remainingPurse,
      remainingRtmCards: budget.remainingRtmCards
    }
  };
}

module.exports = {
  analyzeRetentions
};
