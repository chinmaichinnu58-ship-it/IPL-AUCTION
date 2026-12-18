const { normalizeName } = require('./playerReconciliation');
const { squadPlayerId, nationality } = require('./squadIdentity');
const { withRetainedProfiles } = require('./retainedPlayerProfile');

function validateLineup(team, payload = {}) {
  const squad = withRetainedProfiles(team || {});
  const resolve = value => {
    const key = String(value || '');
    const exact = squad.filter(p => squadPlayerId(p) === key && key);
    const matches = exact.length ? exact : squad.filter(p => normalizeName(p.playerName || p.name) === normalizeName(key) && key);
    return matches.length === 1 ? matches[0] : null;
  };
  const list = values => Array.isArray(values) ? values.map(resolve) : [];
  const xi = list(payload.playingXI);
  const id = p => squadPlayerId(p) || normalizeName(p?.playerName || p?.name);
  const name = p => p?.playerName || p?.name || '';
  const ids = players => players.map(id);
  if (xi.length !== 11 || xi.some(p => !p) || new Set(ids(xi)).size !== 11) return { valid: false, message: 'Select exactly 11 different players belonging to this team.' };
  const order = list(payload.battingOrder ?? payload.playingXI);
  const bowling = list(payload.bowlingOptions || []);
  const captain = resolve(payload.captain), vice = resolve(payload.viceCaptain);
  const keeper = resolve(payload.wicketKeeper), impact = resolve(payload.impactPlayer), replaces = resolve(payload.impactReplaces);
  const xiIds = new Set(ids(xi));
  if (order.length !== 11 || order.some(p => !p || !xiIds.has(id(p))) || new Set(ids(order)).size !== 11) return { valid: false, message: 'Batting order must contain each Playing XI player exactly once.' };
  if (!captain || !vice || id(captain) === id(vice) || !xiIds.has(id(captain)) || !xiIds.has(id(vice))) return { valid: false, message: 'Choose different captain and vice-captain from the Playing XI.' };
  if (team?.seasonCaptain && team.seasonCaptain.announcementStatus !== 'PENDING') {
    const official = team.seasonCaptain.playerId ? resolve(team.seasonCaptain.playerId) : resolve(team.seasonCaptain.playerName);
    if (!official || id(captain) !== id(official)) return { valid: false, message: 'The announced season captain must lead the Playing XI.' };
  }
  if (!keeper || !xiIds.has(id(keeper)) || !(keeper.isWicketkeeper === true || (keeper.isWicketkeeper == null && /keeper|wicket/i.test(keeper.role || '')))) return { valid: false, message: 'Choose a wicketkeeper from the Playing XI.' };
  if (bowling.some(p => !p || !xiIds.has(id(p))) || new Set(ids(bowling)).size !== bowling.length) return { valid: false, message: 'Bowling options must be unique members of the Playing XI.' };
  if (!impact || xiIds.has(id(impact)) || !replaces || !xiIds.has(id(replaces))) return { valid: false, message: 'Choose a bench Impact Player and a Playing XI replacement.' };
  if ([...xi, impact].some(p => nationality(p) === null)) return { valid: false, message: 'Nationality is missing or inconsistent for a selected player.' };
  const max = Math.max(0, Math.min(4, Number(team?.impactRules?.maxOverseasPlayers ?? 4)));
  const overseas = xi.filter(p => nationality(p) === true).length;
  const final = overseas - Number(nationality(replaces)) + Number(nationality(impact));
  if (overseas > max || final > max) return { valid: false, message: 'Playing XI and Impact Player cannot exceed 4 overseas players.' };
  const make = map => ({ playingXI: xi.map(map), battingOrder: order.map(map), bowlingOptions: bowling.map(map),
    captain: map(captain), viceCaptain: map(vice), wicketKeeper: map(keeper), impactPlayer: map(impact),
    impactReplaces: map(replaces), impactRules: { maxOverseasPlayers: max } });
  return { valid: true, lineup: make(name), playerIds: make(id) };
}

module.exports = { validateLineup };
