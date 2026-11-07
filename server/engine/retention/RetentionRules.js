const RETENTION_RULES = {
  MAX_TOTAL_RETENTIONS: 6,
  MAX_CAPPED_PLAYERS: 5,
  MAX_UNCAPPED_INDIAN_PLAYERS: 2,
  STARTING_PURSE: 1200000000,
  CAPPED_SLABS: [
    180000000,
    140000000,
    110000000,
    180000000,
    140000000
  ],
  UNCAPPED_INDIAN_PRICE: 40000000
};

function getPlayerRetentionCategory(player) {
  if (!player || !player.cappedStatus || !player.country) {
    return { eligible: false, reason: "Player information is incomplete." };
  }

  if (player.cappedStatus === "Capped") {
    return { eligible: true, category: "CAPPED" };
  }

  if (player.cappedStatus === "Uncapped" && player.country === "India") {
    return { eligible: true, category: "UNCAPPED_INDIAN" };
  }

  return {
    eligible: false,
    reason: "Player is not eligible for retention."
  };
}

function calculateSimulatorRtmCards(totalRetentions) {
  const count = Math.max(0, Number(totalRetentions) || 0);
  if (count <= 4) return 2;
  if (count === 5) return 1;
  return 0; // 6 direct retentions
}

function validateRetentions(players = []) {
  if (!Array.isArray(players)) {
    return { valid: false, message: "Retentions must be an array." };
  }

  const names = players.map(player =>
    String(player.name || player.playerName || "").trim().toLowerCase()
  );

  if (names.some(name => !name)) {
    return { valid: false, message: "Every retained player must have a name." };
  }

  if (new Set(names).size !== names.length) {
    return { valid: false, message: "Duplicate players are not allowed." };
  }

  if (players.length > RETENTION_RULES.MAX_TOTAL_RETENTIONS) {
    return { valid: false, message: "Maximum 6 direct retentions are allowed." };
  }

  let cappedCount = 0;
  let uncappedIndianCount = 0;
  let cappedCost = 0;
  let uncappedCost = 0;

  for (const player of players) {
    const result = getPlayerRetentionCategory(player);

    if (!result.eligible) {
      return { valid: false, message: result.reason };
    }

    if (result.category === "CAPPED") {
      cappedCount++;

      if (cappedCount > RETENTION_RULES.MAX_CAPPED_PLAYERS) {
        return { valid: false, message: "Maximum 5 capped players are allowed." };
      }

      cappedCost += RETENTION_RULES.CAPPED_SLABS[cappedCount - 1];
    } else {
      uncappedIndianCount++;

      if (uncappedIndianCount > RETENTION_RULES.MAX_UNCAPPED_INDIAN_PLAYERS) {
        return {
          valid: false,
          message: "Maximum 2 uncapped Indian players are allowed."
        };
      }

      uncappedCost += RETENTION_RULES.UNCAPPED_INDIAN_PRICE;
    }
  }

  return {
    valid: true,
    cappedCount,
    uncappedIndianCount,
    totalRetentions: players.length,
    cappedCost,
    uncappedCost,
    totalDeduction: cappedCost + uncappedCost,
    remainingPurse: RETENTION_RULES.STARTING_PURSE - cappedCost - uncappedCost,
    remainingRtmCards: calculateSimulatorRtmCards(players.length)
  };
}

module.exports = {
  RETENTION_RULES,
  getPlayerRetentionCategory,
  validateRetentions,
  calculateSimulatorRtmCards
};
