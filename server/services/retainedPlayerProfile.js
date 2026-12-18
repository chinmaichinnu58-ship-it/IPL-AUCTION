const { normalizePlayerName } = require('./playerProfile');
const official2025 = Object.values(require('../retainedPlayers.json')).flat();
const historical = Object.values(require('../retention/ipl2024/completeSquads.json').teams).flat();
const career = require('../data/career-stats/retained_players.json').players;
const catalogSnapshot = require('../data/career-stats/players-before-auction-sets-1793468339922.json');
const stats = require('../data/career-stats/github_ipl_players_stats_source.json').players;
const source = [...official2025, ...historical, ...career, ...catalogSnapshot, ...stats];
const byName = new Map();
const countryAliases = { ind: 'india', aus: 'australia', eng: 'england', nzl: 'new zealand', nz: 'new zealand',
  rsa: 'south africa', sa: 'south africa', sl: 'sri lanka', sri: 'sri lanka', wi: 'west indies',
  afg: 'afghanistan', ban: 'bangladesh', pak: 'pakistan', ire: 'ireland', zim: 'zimbabwe', nep: 'nepal' };
for (const row of source) {
  const key = normalizePlayerName(row.name || row.playerName);
  if (!byName.has(key)) byName.set(key, []);
  byName.get(key).push(row);
}

// The supplied mini retention list contains names and salaries only.
// Use a nationality only when the existing reference records agree.
function retainedPlayerProfile(player) {
  const key = normalizePlayerName(player.name || player.playerName);
  const matches = byName.get(key) || [];
  const values = matches.map(row => String(row.country || row.nationality || '').trim().toLowerCase()).filter(Boolean);
  const overseasFlag = values.includes('os');
  const countries = [...new Set(values.filter(v => !['os', 'unknown', 'n/a'].includes(v)).map(v => countryAliases[v] || v))];
  if (countries.length > 1 || (countries[0] === 'india' && overseasFlag)) return {};
  if (!countries.length) return overseasFlag ? { isOverseas: true, classificationSource: 'Existing overseas classification' } : {};
  const country = countries[0].replace(/\b\w/g, letter => letter.toUpperCase());
  return { country, isOverseas: countries[0] !== 'india', classificationSource: 'Existing retention and career records' };
}

function withRetainedProfiles(team) {
  const retained = new Set((team.retentionSelection || []).map(p => normalizePlayerName(p.playerName)));
  return (team.squad || []).map(raw => {
    const player = raw.toObject ? raw.toObject() : raw;
    if (player.country || typeof player.isOverseas === 'boolean' || !retained.has(normalizePlayerName(player.playerName))) return player;
    return { ...player, ...retainedPlayerProfile(player) };
  });
}

module.exports = { retainedPlayerProfile, withRetainedProfiles };
