import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { validateLineup } = require('./lineupService.js');

const squad = Array.from({ length: 12 }, (_, index) => ({
  playerName: `Player ${index + 1}`,
  role: index === 0 ? 'Wicketkeeper Batter' : index > 7 ? 'Bowler' : 'Batter',
  country: 'India'
}));
const eleven = squad.slice(0, 11).map(player => player.playerName);
const payload = {
  playingXI: eleven,
  battingOrder: eleven,
  bowlingOptions: ['Player 9', 'Player 10', 'Player 11'],
  wicketKeeper: 'Player 1',
  captain: 'Player 2',
  viceCaptain: 'Player 3',
  impactPlayer: 'Player 12',
  impactReplaces: 'Player 11',
  impactRules: { maxOverseasPlayers: 4 }
};

describe('announced season captain lineup rule', () => {
  it('rejects a different match-day captain once the season captain is announced', () => {
    const result = validateLineup({ squad, seasonCaptain: { playerName: 'Player 4', announcementStatus: 'ANNOUNCED' } }, payload);
    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/announced season captain/i);
  });

  it('allows the announced season captain to lead the eligible XI', () => {
    const result = validateLineup({ squad, seasonCaptain: { playerName: 'Player 4', announcementStatus: 'ANNOUNCED' } }, { ...payload, captain: 'Player 4' });
    expect(result.valid).toBe(true);
    expect(result.lineup.captain).toBe('Player 4');
  });
});
