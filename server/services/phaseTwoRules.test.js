import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { nationality, squadCounts, prepareTrade, resolveTradePlayers } = require('./squadIdentity');
const { validateAndPriceCustomRetentions } = require('./customRetention');
const { validateLineup } = require('./lineupService');
const { RETENTION_RULES } = require('../retention/RetentionRules');
const { settleCustomRetention } = require('./retentionSettlement');
const mongoose = require('mongoose');
const AuctionRoom = require('../models/AuctionRoom');
const Team = require('../models/Team');

const player = (id, country = 'India', name = id) => ({ playerId: id, playerName: name, country, role: 'Batter' });
const team = (squad, purse = 100) => ({ squad, purse, maxSquadSize: 25 });

describe('trade rules', () => {
  it.each(['India', 'Australia'])('transfers a %s player and recalculates both squads and cash', country => {
    const result = prepareTrade(team([player('a', country)]), team([player('b')]), ['a'], [], 20);
    expect(result.fromCounts).toEqual({ indianCount: 0, overseasCount: 0, squadSize: 0 });
    expect(result.toCounts).toEqual({ indianCount: country === 'India' ? 2 : 1, overseasCount: country === 'India' ? 0 : 1, squadSize: 2 });
    expect([result.fromPurse, result.toPurse]).toEqual([80, 120]);
  });
  it('checks the receiving overseas limit', () => {
    const overseas = Array.from({ length: 8 }, (_, i) => player('o' + i, 'Australia'));
    expect(() => prepareTrade(team([player('a', 'England')]), team(overseas), ['a'], [], 0)).toThrow(/overseas/i);
  });
  it('checks both teams and ownership and rejects duplicate transfers', () => {
    expect(() => prepareTrade(team([player('a')]), team([]), ['a', 'a'], [], 0)).toThrow(/duplicate/i);
    expect(() => prepareTrade(team([player('a')]), team([player('b')]), ['b'], [], 0)).toThrow(/belongs/i);
    expect(() => prepareTrade(team([player('a')]), { ...team([player('b')]), maxSquadSize: 1 }, ['a'], [], 0)).toThrow(/squad limit/i);
  });
  it('distinguishes identical names by ID and rejects ambiguous legacy names', () => {
    const squad = [player('a', 'India', 'Same Name'), player('b', 'England', 'Same Name')];
    expect(resolveTradePlayers(squad, ['b'])[0].playerId).toBe('b');
    expect(() => resolveTradePlayers(squad, ['Same Name'], true)).toThrow(/ambiguous/i);
  });
  it('rejects unknown classification and insufficient cash', () => {
    expect(() => squadCounts([player('a', '')])).toThrow(/nationality/i);
    expect(() => prepareTrade(team([player('a')], 5), team([]), ['a'], [], 6)).toThrow(/purse/i);
  });
});

describe('retention rules', () => {
  const capped = id => ({ name: id, country: 'India', cappedStatus: 'Capped' });
  it('deducts the new cost and refunds the previous cost when a selection changes', async () => {
    const team = { teamName: 'A', purse: RETENTION_RULES.STARTING_PURSE, retentionCost: 0, squad: [], save: vi.fn() };
    const session = { withTransaction: async fn => fn(), endSession: async () => {} };
    const start = vi.spyOn(mongoose, 'startSession').mockResolvedValue(session);
    const room = vi.spyOn(AuctionRoom, 'findOneAndUpdate').mockResolvedValue({});
    const teams = vi.spyOn(Team, 'find').mockReturnValue({ session: async () => [team] });
    try {
      await settleCustomRetention('TEST', 'A', [capped('a')]);
      expect(team.purse).toBe(RETENTION_RULES.STARTING_PURSE - RETENTION_RULES.CAPPED_SLABS[0]);
      await settleCustomRetention('TEST', 'A', [capped('a'), capped('b')]);
      expect(team.purse).toBe(RETENTION_RULES.STARTING_PURSE - RETENTION_RULES.CAPPED_SLABS[0] - RETENTION_RULES.CAPPED_SLABS[1]);
      await settleCustomRetention('TEST', 'A', []);
      expect(team.purse).toBe(RETENTION_RULES.STARTING_PURSE);
    } finally { start.mockRestore(); room.mockRestore(); teams.mockRestore(); }
  });
  it('uses configured slabs and rejects duplicate or excessive selections', () => {
    const result = validateAndPriceCustomRetentions([capped('a'), capped('b')]);
    expect(result.budget.totalDeduction).toBe(RETENTION_RULES.CAPPED_SLABS[0] + RETENTION_RULES.CAPPED_SLABS[1]);
    expect(validateAndPriceCustomRetentions([capped('a'), capped('a')]).valid).toBe(false);
    expect(validateAndPriceCustomRetentions(Array.from({ length: 5 }, (_, i) => capped(String(i)))).valid).toBe(false);
  });
  it('rejects incorrect prices, classifications and disabled overseas uncapped players', () => {
    expect(validateAndPriceCustomRetentions([{ ...capped('a'), simulatorRetentionPrice: 1 }]).valid).toBe(false);
    expect(validateAndPriceCustomRetentions([{ ...capped('a'), cappedStatus: 'Unknown' }]).valid).toBe(false);
    expect(validateAndPriceCustomRetentions([{ name: 'a', country: 'England', cappedStatus: 'Uncapped' }]).valid).toBe(false);
  });
  it('rejects a cost above the starting purse', () => {
    expect(validateAndPriceCustomRetentions([{ name: 'a', country: 'England', cappedStatus: 'Uncapped' }],
      { allowOverseasUncapped: true, overseasUncappedPrice: RETENTION_RULES.STARTING_PURSE + 1 }).valid).toBe(false);
  });
  it('propagates a failed transaction and closes the session', async () => {
    const endSession = vi.fn();
    const session = { withTransaction: async fn => fn(), endSession };
    const start = vi.spyOn(mongoose, 'startSession').mockResolvedValue(session);
    const room = vi.spyOn(AuctionRoom, 'findOneAndUpdate').mockRejectedValue(new Error('database unavailable'));
    try {
      await expect(settleCustomRetention('TEST', 'A', [capped('a')])).rejects.toThrow('database unavailable');
      expect(endSession).toHaveBeenCalledOnce();
    } finally { start.mockRestore(); room.mockRestore(); }
  });
});

describe('Playing XI rules', () => {
  const squad = Array.from({ length: 12 }, (_, i) => ({ ...player('p' + i), role: i === 0 ? 'Wicketkeeper' : 'Batter' }));
  const xi = squad.slice(0, 11).map(p => p.playerId);
  const payload = { playingXI: xi, battingOrder: xi, bowlingOptions: ['p8'], wicketKeeper: 'p0',
    captain: 'p1', viceCaptain: 'p2', impactPlayer: 'p11', impactReplaces: 'p10' };
  it('accepts a valid ID-based lineup and repeated submissions have the same result', () => {
    const first = validateLineup({ squad }, payload);
    expect(first.valid).toBe(true);
    expect(first.playerIds.playingXI).toEqual(xi);
    expect(validateLineup({ squad }, payload)).toEqual(first);
  });
  it.each([
    [{ playingXI: [...xi.slice(0, 10), 'p0'] }, /different/i],
    [{ playingXI: [...xi.slice(0, 10), 'other-team'] }, /belonging/i],
    [{ playingXI: xi.slice(0, 10) }, /exactly 11/i],
    [{ captain: 'p11' }, /captain/i],
    [{ viceCaptain: 'p1' }, /captain/i]
  ])('rejects invalid selection %j', (change, message) => {
    expect(validateLineup({ squad }, { ...payload, ...change }).message).toMatch(message);
  });
  it('rejects missing and inconsistent nationality and excessive overseas players', () => {
    expect(nationality({ country: 'India', isOverseas: true })).toBeNull();
    const missing = squad.map((p, i) => i === 1 ? { ...p, country: '' } : p);
    expect(validateLineup({ squad: missing }, payload).message).toMatch(/nationality/i);
    const overseas = squad.map((p, i) => i > 0 && i < 6 ? { ...p, country: 'England' } : p);
    expect(validateLineup({ squad: overseas }, payload).message).toMatch(/overseas/i);
  });
});
