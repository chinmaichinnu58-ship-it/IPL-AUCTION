export function normalizePlayerName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const show = value => value === undefined || value === null || value === '' || value === '-' ? 'N/A' : value;

export function getPlayerRichStats(player) {
  if (!player) return [];
  const stats = { ...player, ...(player.stats || {}), ...(player.careerStats || {}) };
  const role = String(player.role || player.playerRole || player.playingRole || '').toLowerCase();
  const allRounder = /all.?round/.test(role);
  const bowler = !allRounder && /bowler|bowling|spinner|fast/.test(role);
  const keeper = /keeper|wicket/.test(role);
  const batting = [
    ['MATCHES', stats.matches], ['RUNS', stats.runs], ['AVERAGE', stats.average],
    ['STRIKE RATE', stats.strikeRate], ['50s', stats.fifties], ['100s', stats.hundreds],
    ['FOURS', stats.fours], ['SIXES', stats.sixes], ['HIGH SCORE', stats.highestScore]
  ];
  const bowling = [
    ['MATCHES', stats.matches], ['WICKETS', stats.wickets], ['ECONOMY', stats.economy],
    ['AVERAGE', stats.bowlingAverage], ['BOWLING STRIKE RATE', stats.bowlingStrikeRate],
    ['4-WICKET HAULS', stats.fourWicketHauls], ['5-WICKET HAULS', stats.fiveWicketHauls]
  ];
  const sections = [];
  if (!bowler || allRounder || keeper) {
    sections.push({ title: allRounder ? 'BATTING' : 'BATTING', stats: batting.map(([label, value]) => [label, show(value)]) });
  }
  if (bowler || allRounder) {
    sections.push({ title: 'BOWLING', stats: bowling.map(([label, value]) => [label, show(value)]) });
  }
  if (keeper) {
    sections.push({ title: 'WICKETKEEPING', stats: [['CATCHES', show(stats.catches)], ['STUMPINGS', show(stats.stumpings)]] });
  }
  return sections;
}
