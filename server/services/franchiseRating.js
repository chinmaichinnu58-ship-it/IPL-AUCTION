// Franchise summaries aggregate only the players' manually assigned overall scores.
const score = player => {
  const value = player?.rating?.ratings?.overall ?? player?.ratings?.overall;
  return Number.isFinite(Number(value)) && value !== null && value !== undefined ? Number(value) : null;
};
const average = values => values.length
  ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10
  : null;

function strongestXI(players = []) {
  const ordered = [...players].filter(player => score(player) !== null)
    .sort((a, b) => score(b) - score(a));
  const selected = [];
  let overseas = 0;
  for (const player of ordered) {
    if (selected.length === 11) break;
    if (player.isOverseas && overseas >= 4) continue;
    selected.push(player);
    if (player.isOverseas) overseas += 1;
  }
  return selected;
}

function rateFranchise(players = []) {
  const xi = strongestXI(players);
  const ratedScores = players.map(score).filter(value => value !== null);
  const squadAverage = average(ratedScores);
  const xiAverage = average(xi.map(score).filter(value => value !== null));
  const coveragePercent = players.length ? Math.round(ratedScores.length / players.length * 100) : 0;
  return {
    overallFranchiseRating: squadAverage,
    averagePlayerRating: squadAverage,
    playingXIStrength: xiAverage,
    ratedPlayers: ratedScores.length,
    squadPlayers: players.length,
    coveragePercent,
    selectedXI: xi.map(player => player.playerId || player.canonicalPlayerId || player.playerName),
    explanation: "Franchise rating is the average of all valid manually assigned player overall ratings in the squad. Unrated players are excluded; strongest eligible XI strength is retained as a separate metric."
  };
}

module.exports = { strongestXI, rateFranchise };
