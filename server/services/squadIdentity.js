const crypto = require('node:crypto');
const { normalizePlayerName } = require('./playerProfile');

function squadPlayerId(player) {
  return String(player?.playerId || player?._id || '').trim();
}

function nationality(player) {
  const country = String(player?.country || '').trim().toLowerCase();
  const knownCountry = country && !['unknown', 'unverified', 'n/a', 'null'].includes(country);
  const fromCountry = knownCountry ? country !== 'india' : null;
  const explicit = typeof player?.isOverseas === 'boolean' ? player.isOverseas : null;
  if (fromCountry !== null && explicit !== null && fromCountry !== explicit) return null;
  return explicit ?? fromCountry;
}

function squadCounts(squad) {
  let indianCount = 0, overseasCount = 0;
  const ids = new Set();
  for (const player of squad || []) {
    const id = squadPlayerId(player);
    if (!id || ids.has(id)) throw new Error('Squad contains a missing or duplicate player ID.');
    ids.add(id);
    const overseas = nationality(player);
    if (overseas === null) throw new Error('Player nationality is missing or inconsistent.');
    if (overseas) overseasCount++; else indianCount++;
  }
  return { indianCount, overseasCount, squadSize: ids.size };
}

// Old retention data has no catalog IDs. The same source identity is used
// across teams so a retained player cannot be assigned twice.
function retentionPlayerId(name) {
  return 'retention-' + crypto.createHash('sha256').update(normalizePlayerName(name)).digest('hex').slice(0, 24);
}

function resolveTradePlayers(squad, values, legacy = false) {
  const selected = [];
  const seen = new Set();
  for (const value of values || []) {
    const id = String(value || '').trim();
    let matches = (squad || []).filter(p => squadPlayerId(p) === id);
    if (!matches.length && legacy) matches = (squad || []).filter(p =>
      normalizePlayerName(p.playerName || p.name) === normalizePlayerName(id));
    if (matches.length !== 1 || !id) throw new Error('A selected player is missing, ambiguous, or belongs to another team.');
    const resolvedId = squadPlayerId(matches[0]);
    if (!resolvedId || seen.has(resolvedId)) throw new Error('Duplicate or missing player ID in trade.');
    seen.add(resolvedId);
    selected.push(matches[0]);
  }
  return selected;
}

function prepareTrade(from, to, offeredIds, requestedIds, cash, legacy = false) {
  const { withRetainedProfiles } = require('./retainedPlayerProfile');
  from = { ...from.toObject?.() || from, squad: withRetainedProfiles(from) };
  to = { ...to.toObject?.() || to, squad: withRetainedProfiles(to) };
  const offered = resolveTradePlayers(from.squad, offeredIds, legacy);
  const requested = resolveTradePlayers(to.squad, requestedIds, legacy);
  const outgoing = new Set(offered.map(squadPlayerId)), incoming = new Set(requested.map(squadPlayerId));
  if ([...outgoing].some(id => incoming.has(id))) throw new Error('A player cannot be traded on both sides.');
  if (!Number.isSafeInteger(cash) || cash < 0 || Number(from.purse) < cash) throw new Error('The proposing team has insufficient purse or invalid cash.');
  const plain = p => ({ ...(p.toObject ? p.toObject() : p), playerId: squadPlayerId(p) });
  const fromSquad = [...from.squad.filter(p => !outgoing.has(squadPlayerId(p))).map(plain), ...requested.map(plain)];
  const toSquad = [...to.squad.filter(p => !incoming.has(squadPlayerId(p))).map(plain), ...offered.map(plain)];
  const fromCounts = squadCounts(fromSquad), toCounts = squadCounts(toSquad);
  for (const [team, counts] of [[from, fromCounts], [to, toCounts]]) {
    if (counts.squadSize > Number(team.maxSquadSize || 25)) throw new Error('This trade would exceed a team squad limit.');
    if (counts.overseasCount > 8) throw new Error('This trade would exceed the limit of 8 overseas players in a squad.');
  }
  return { fromSquad, toSquad, fromCounts, toCounts, fromPurse: Number(from.purse) - cash, toPurse: Number(to.purse) + cash,
    offeredIds: [...outgoing], requestedIds: [...incoming] };
}

module.exports = { squadPlayerId, nationality, squadCounts, retentionPlayerId, resolveTradePlayers, prepareTrade };
