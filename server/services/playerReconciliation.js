const { normalizeName } = require('./customRetention');

function identity(player) {
  const id = player?._id || player?.playerId || player?.id || player?.auctionId || player?.auctionNumber;
  return id == null || id === '' ? null : String(id);
}

function uniqueByIdentityOrName(players = []) {
  const seenIds = new Set();
  const seenNames = new Set();
  return players.filter(player => {
    const id = identity(player);
    const name = normalizeName(player?.name || player?.playerName);
    if (id && seenIds.has(id)) return false;
    if (!id && name && seenNames.has(name)) return false;
    if (id) seenIds.add(id);
    if (name) seenNames.add(name);
    return Boolean(id || name);
  });
}

function reconcilePlayerSets({ auctionPlayers = [], previousSquads = {}, officialRetentions = {}, customRetentions = [] } = {}) {
  const pool = uniqueByIdentityOrName(auctionPlayers);
  const allPrevious = Object.entries(previousSquads).flatMap(([team, players]) =>
    (Array.isArray(players) ? players : []).map(player => ({ ...player, previousTeam: team }))
  );
  const official = Object.entries(officialRetentions).flatMap(([team, players]) =>
    (Array.isArray(players) ? players : []).map(player => ({ ...player, previousTeam: team }))
  );
  const nameMap = new Map();
  for (const player of pool) {
    const key = normalizeName(player.name || player.playerName);
    if (!nameMap.has(key)) nameMap.set(key, []);
    nameMap.get(key).push(player);
  }
  const ambiguousMatches = [];
  const match = candidate => {
    const candidateId = identity(candidate);
    if (candidateId) {
      const byId = pool.filter(player => identity(player) === candidateId);
      if (byId.length === 1) return byId[0];
    }
    const key = normalizeName(candidate.name || candidate.playerName);
    const hits = nameMap.get(key) || [];
    if (hits.length > 1) ambiguousMatches.push({ name: candidate.name || candidate.playerName, candidates: hits.map(identity).filter(Boolean) });
    return hits.length === 1 ? hits[0] : null;
  };

  const officialNames = new Set(official.map(player => normalizeName(player.playerName || player.name)));
  const customNames = new Set(customRetentions.map(player => normalizeName(player.playerName || player.name)));
  const previousNames = new Set(allPrevious.map(player => normalizeName(player.name || player.playerName)));
  const poolNames = new Set(pool.map(player => normalizeName(player.name || player.playerName)));
  const officialAuctionPlayers = pool.filter(player => !officialNames.has(normalizeName(player.name || player.playerName)));
  const missingPreviousSquadPlayers = uniqueByIdentityOrName(allPrevious.filter(player => {
    const name = normalizeName(player.name || player.playerName);
    return name && !poolNames.has(name) && !officialNames.has(name);
  }));
  const retentionAuctionPlayers = uniqueByIdentityOrName(missingPreviousSquadPlayers.filter(player => !customNames.has(normalizeName(player.name || player.playerName))));
  const excludedNames = new Set([...officialNames, ...customNames]);
  const mainAuctionPlayers = pool.filter(player => !excludedNames.has(normalizeName(player.name || player.playerName)));
  const matchedPreviousSquad = allPrevious.map(player => ({ player, match: match(player) })).filter(entry => entry.match);

  return {
    officialAuctionPlayers,
    officiallyRetainedPlayers: uniqueByIdentityOrName(official),
    customRetainedPlayers: uniqueByIdentityOrName(customRetentions),
    missingPreviousSquadPlayers,
    retentionAuctionPlayers,
    mainAuctionPlayers,
    ambiguousMatches,
    matchedPreviousSquadCount: matchedPreviousSquad.length,
    uniqueAuctionPoolCount: pool.length,
    duplicateAuctionRecordsRemoved: auctionPlayers.length - pool.length,
    unmatchedPreviousSquadCount: allPrevious.length - matchedPreviousSquad.length
  };
}

module.exports = { reconcilePlayerSets, normalizeName, uniqueByIdentityOrName };
