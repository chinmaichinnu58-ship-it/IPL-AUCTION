import { describe, expect, it } from 'vitest';
import summary from './auctionTeamSummary.js';

const { AUCTION_TEAM_SUMMARY_SELECT, toAuctionTeamSummary } = summary;

describe('auction team summaries', () => {
  it('selects the auction view fields without unrelated team settings', () => {
    expect(AUCTION_TEAM_SUMMARY_SELECT).toContain('teamName');
    expect(AUCTION_TEAM_SUMMARY_SELECT).toContain('edition');
    expect(AUCTION_TEAM_SUMMARY_SELECT).toContain('purse');
    expect(AUCTION_TEAM_SUMMARY_SELECT).toContain('squad.playerName');
    expect(AUCTION_TEAM_SUMMARY_SELECT).toContain('retentionSelection.playerName');
    expect(AUCTION_TEAM_SUMMARY_SELECT).toContain('seasonCaptain');
    expect(AUCTION_TEAM_SUMMARY_SELECT).not.toContain('playingXI');
    expect(AUCTION_TEAM_SUMMARY_SELECT).not.toContain('impactRules');
  });

  it('keeps the team and retention data used by the auction UI', () => {
    const team = {
      _id: 'team-id', edition: '2026-mini', teamName: 'RCB', purse: 800000000,
      squad: [{ playerName: 'Player', role: 'BATTER', country: 'India', price: 10000000 }],
      retainedPlayers: ['Retained Player'],
      retentionSelection: [{ playerName: 'Retained Player', simulatorRetentionPrice: 100000000 }],
      rtmCardsRemaining: 2, overseasCount: 1, indianCount: 3,
      playingXI: ['Not required by the auction summary']
    };

    expect(toAuctionTeamSummary(team)).toEqual({
      _id: 'team-id', edition: '2026-mini', teamName: 'RCB', purse: 800000000,
      squad: team.squad,
      retainedPlayers: team.retainedPlayers,
      retentionSelection: team.retentionSelection,
      rtmCardsRemaining: 2, overseasCount: 1, indianCount: 3, seasonCaptain: null
    });
  });
});
