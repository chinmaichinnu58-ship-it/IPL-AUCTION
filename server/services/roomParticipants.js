function countHumanParticipants(teams = []) {
  return teams.filter(entry => {
    const userType = String(entry?.userType || '').toUpperCase();
    return ['HOST', 'MANAGER'].includes(userType) && entry?.aiBot !== true && Boolean(String(entry?.userId || '').trim());
  }).length;
}

module.exports = { countHumanParticipants };
