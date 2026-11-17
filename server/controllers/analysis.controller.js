const Team = require('../models/Team');
const PlayerStats = require('../models/PlayerStats');
const ratingRepository = require('../services/ratingRepository');
const { rateFranchise } = require('../services/franchiseRating');

const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z]/g, '');
const roleOf = (role = '') => {
  const r = norm(role);
  if (r.includes('keeper') || r === 'wk' || r.includes('wicket')) return 'keeper';
  if (r.includes('allround') || r.includes('allrounder')) return 'allrounder';
  if (r.includes('bowler') || r.includes('bowling')) return 'bowler';
  if (r.includes('batter') || r.includes('batsman') || r.includes('batting') || r.includes('opener')) return 'batter';
  return 'unknown';
};
const n = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;

function analyseTeam(team, statsByName) {
  const squad = Array.isArray(team.squad) ? team.squad : [];
  const players = squad.map(p => {
    const name = p.playerName || p.name || 'Unknown';
    return { ...p, playerName: name, category: roleOf(p.role), stats: statsByName.get(norm(name)) || null, rating: ratingRepository.lookupPlayer(p) };
  });
  const count = (category) => players.filter(p => p.category === category).length;
  const keepers = count('keeper');
  const allrounders = count('allrounder');
  const bowlers = count('bowler');
  const batters = count('batter');
  const unknown = count('unknown');
  const indian = n(team.indianCount);
  const overseas = n(team.overseasCount);
  const purseCr = n(team.purse) / 1e7;
  const total = players.length;

  // These are transparent squad-composition scores, not predictions of match wins.
  const dimensions = [
    { key: 'Batting depth', score: Math.round(Math.min(100, (batters * 18 + allrounders * 8))), detail: `${batters} listed batters, ${allrounders} all-rounders` },
    { key: 'Bowling resources', score: Math.round(Math.min(100, (bowlers * 17 + allrounders * 8))), detail: `${bowlers} listed bowlers, ${allrounders} all-rounders` },
    { key: 'Wicketkeeping', score: keepers >= 2 ? 100 : keepers === 1 ? 65 : 15, detail: `${keepers} listed wicketkeeper${keepers === 1 ? '' : 's'}` },
    { key: 'Squad depth', score: Math.round(Math.min(100, total / 25 * 100)), detail: `${total}/25 squad places filled` },
  ];
  const strengths = [];
  const needs = [];
  if (batters >= 5) strengths.push('Good listed batting numbers'); else needs.push('Add batting depth; fewer than 5 players are tagged as specialist batters');
  if (bowlers + allrounders >= 6) strengths.push('Reasonable bowling options by listed roles'); else needs.push('Target more bowling options; fewer than 6 bowlers/all-rounders are listed');
  if (keepers >= 2) strengths.push('Has a backup wicketkeeper by listed role'); else if (keepers === 1) needs.push('Only one listed wicketkeeper; consider a backup'); else needs.push('No player is tagged as a wicketkeeper');
  if (total < 18) needs.push(`Squad is still short of depth (${total}/25 players)`);
  if (overseas >= 8) needs.push('Overseas limit reached (8); future overseas signings are blocked');
  if (purseCr < 10) needs.push('Low remaining purse; prioritize value buys');
  if (unknown) needs.push(`${unknown} player role${unknown === 1 ? '' : 's'} could not be classified; role ratings may be incomplete`);

  const statsAvailable = players.filter(p => p.stats && (n(p.stats.matches) > 0 || n(p.stats.runs) > 0 || n(p.stats.wickets) > 0)).length;
  const confidence = statsAvailable >= Math.max(3, Math.ceil(total * 0.35)) ? 'Moderate' : 'Low';
  // A transparent balance score is intentionally not described as player quality.
  const balance = Math.round(dimensions.reduce((sum, d) => sum + d.score, 0) / dimensions.length);
  const roleCounts = { batters, bowlers, allrounders, keepers, unknown };
  const globalRating = rateFranchise(players);
  return {
    teamName: team.teamName,
    overallBalance: balance,
    label: balance >= 75 ? 'Well-covered on listed roles' : balance >= 50 ? 'Some role gaps' : 'Major role gaps',
    purseCr: Number(purseCr.toFixed(2)),
    squadSize: total,
    overseasCount: overseas,
    indianCount: indian,
    roleCounts,
    dimensions,
    strengths: strengths.slice(0, 3),
    needs: needs.slice(0, 5),
    evidence: { playerStatsMatched: statsAvailable, squadPlayers: total, note: 'Scores measure role coverage and squad depth from stored role labels. They are not a match-win probability or a player-skill rating.' },
    confidence,
    globalRating,
  };
}

exports.getRoomAnalysis = async (req, res) => {
  try {
    const { roomId } = req.params;
    if (!roomId) return res.status(400).json({ message: 'Room ID is required.' });
    const teams = await Team.find({ roomId }).lean();
    if (!teams.length) return res.status(404).json({ message: 'No teams found for this auction room.' });
    const names = [...new Set(teams.flatMap(t => (t.squad || []).map(p => p.playerName || p.name).filter(Boolean)))];
    const stats = names.length ? await PlayerStats.find({ playerName: { $in: names } }).lean() : [];
    const statsByName = new Map(stats.map(s => [norm(s.playerName), s]));
    const analysis = teams.map(t => analyseTeam(t, statsByName));
    return res.json({ roomId, updatedAt: new Date().toISOString(), teams: analysis, methodology: 'Deterministic squad-role coverage and depth indicators; no invented death-over/powerplay metrics.' });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};
