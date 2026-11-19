const { normalizeName } = require('./playerReconciliation');

function validateLineup(team, payload = {}) {
  const squad = Array.isArray(team?.squad) ? team.squad : [];
  const playerFor = new Map(squad.map(player => [normalizeName(player.playerName || player.name), player]));
  const playingXI = (Array.isArray(payload.playingXI) ? payload.playingXI : []).map(normalizeName).filter(Boolean);
  const battingOrder = (Array.isArray(payload.battingOrder) ? payload.battingOrder : playingXI).map(normalizeName).filter(Boolean);
  const bowlingOptions = (Array.isArray(payload.bowlingOptions) ? payload.bowlingOptions : []).map(normalizeName).filter(Boolean);
  const impactPlayer = normalizeName(payload.impactPlayer);
  const impactReplaces = normalizeName(payload.impactReplaces);
  const wicketKeeper = normalizeName(payload.wicketKeeper);
  const captain = normalizeName(payload.captain);
  const viceCaptain = normalizeName(payload.viceCaptain);

  if (playingXI.length !== 11 || new Set(playingXI).size !== 11) return { valid: false, message: 'Select exactly 11 different players for the Playing XI.' };
  if (playingXI.some(name => !playerFor.has(name))) return { valid: false, message: 'Every Playing XI player must belong to this team.' };
  if (battingOrder.length !== 11 || new Set(battingOrder).size !== 11 || battingOrder.some(name => !playingXI.includes(name))) return { valid: false, message: 'Batting order must contain each Playing XI player exactly once.' };
  if (!captain || !viceCaptain || captain === viceCaptain || !playingXI.includes(captain) || !playingXI.includes(viceCaptain)) return { valid: false, message: 'Choose different captain and vice-captain from the Playing XI.' };
  const seasonCaptain = team?.seasonCaptain;
  const seasonCaptainIsOfficial = seasonCaptain && seasonCaptain.announcementStatus !== 'PENDING';
  const officialCaptain = normalizeName(seasonCaptain?.playerName);
  if (seasonCaptainIsOfficial && (!playingXI.includes(officialCaptain) || captain !== officialCaptain)) {
    return { valid: false, message: 'The announced season captain must be in the Playing XI and selected as its match-day captain.' };
  }
  const keeper = playerFor.get(wicketKeeper);
  if (!keeper || !playingXI.includes(wicketKeeper) || !/keeper|wicket/i.test(String(keeper.role || ''))) return { valid: false, message: 'Choose a wicketkeeper from the Playing XI.' };
  if (bowlingOptions.some(name => !playingXI.includes(name)) || new Set(bowlingOptions).size !== bowlingOptions.length) return { valid: false, message: 'Bowling options must be unique members of the Playing XI.' };
  if (!impactPlayer || !playerFor.has(impactPlayer) || playingXI.includes(impactPlayer)) return { valid: false, message: 'Select one Impact Player from the squad, outside the Playing XI.' };
  if (!impactReplaces || !playingXI.includes(impactReplaces)) return { valid: false, message: 'Choose which Playing XI player the Impact Player replaces.' };

  const maxOverseas = Math.max(0, Math.min(4, Number(payload.impactRules?.maxOverseasPlayers ?? 4)));
  const isOverseas = player => String(player?.country || '').toLowerCase() !== 'india';
  const xiOverseas = playingXI.filter(name => isOverseas(playerFor.get(name))).length;
  const finalOverseas = xiOverseas - (isOverseas(playerFor.get(impactReplaces)) ? 1 : 0) + (isOverseas(playerFor.get(impactPlayer)) ? 1 : 0);
  if (xiOverseas > maxOverseas || finalOverseas > maxOverseas) return { valid: false, message: `Playing XI and Impact Player cannot exceed ${maxOverseas} overseas players.` };

  const displayName = key => playerFor.get(key)?.playerName || playerFor.get(key)?.name || key;
  return {
    valid: true,
    lineup: {
      playingXI: playingXI.map(displayName),
      wicketKeeper: displayName(wicketKeeper),
      captain: displayName(captain),
      viceCaptain: displayName(viceCaptain),
      battingOrder: battingOrder.map(displayName),
      bowlingOptions: bowlingOptions.map(displayName),
      impactPlayer: displayName(impactPlayer),
      impactReplaces: displayName(impactReplaces),
      impactRules: { maxOverseasPlayers: maxOverseas }
    }
  };
}

module.exports = { validateLineup };
