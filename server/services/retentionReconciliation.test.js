import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { reconcileRetention } = require('./retentionReconciliation');
const room = { roomCode: 'ROOM', auctionType: 'mega', edition: '2025-mega', retentionMode: 'CUSTOM_2024' };
const player = { playerId: 'p1', playerName: 'Player One', country: 'India', cappedStatus: 'Capped',
  retentionOrder: 1, simulatorRetentionPrice: 180000000 };
const team = { teamName: 'A', purse: 1020000000, retentionCost: 180000000,
  retentionSelection: [player], squad: [player] };
const ledger = entries => ({ completeRetention: true, completePurse: true,
  openingBalances: { A: 1200000000 }, entries });
const debit = { id: 'd1', roomId: 'ROOM', teamName: 'A', playerId: 'p1', kind: 'RETENTION_DEBIT', delta: -180000000 };

describe('read-only retention reconciliation', () => {
  it('does not infer historical deductions from a current balance', () => {
    const report = reconcileRetention({ room, teams: [team] });
    expect(report.ledgerStatus).toBe('UNAVAILABLE_OR_INVALID');
    expect(report.teams[0].actualRetentionEffect).toBeNull();
    expect(report.discrepancies).toEqual([]);
  });
  it('identifies duplicate deductions and a mismatched purse', () => {
    const report = reconcileRetention({ room, teams: [team], ledger: ledger([debit, { ...debit, id: 'd2' }]) });
    expect(report.discrepancies.map(d => d.reason)).toContain('RETENTION_LEDGER_DIFFERENCE');
    expect(report.discrepancies.map(d => d.reason)).toContain('PURSE_LEDGER_DIFFERENCE');
    expect(report.discrepancies.find(d => d.reason === 'RETENTION_LEDGER_DIFFERENCE').difference).toBe(-180000000);
  });
  it('accounts for refunds and detects a missing refund for a removed selection', () => {
    const refund = { ...debit, id: 'r1', kind: 'RETENTION_REFUND', delta: 180000000 };
    expect(reconcileRetention({ room, teams: [team], ledger: ledger([debit, refund, { ...debit, id: 'd2' }]) }).discrepancies).toEqual([]);
    const empty = { ...team, retentionSelection: [], retainedPlayers: [], retentionCost: 0, purse: 1020000000 };
    expect(reconcileRetention({ room, teams: [empty], ledger: ledger([debit]) }).discrepancies
      .some(d => d.reason === 'RETENTION_LEDGER_TOTAL_DIFFERENCE')).toBe(true);
  });
  it('reports price and ownership ambiguities without changing inputs', () => {
    const input = { room, teams: [{ ...team, retentionSelection: [{ ...player, simulatorRetentionPrice: 1 }], squad: [] }] };
    const original = JSON.stringify(input);
    const report = reconcileRetention(input);
    expect(report.discrepancies.map(d => d.reason)).toEqual(expect.arrayContaining([
      'RETENTION_PRICE_MISMATCH', 'RETAINED_PLAYER_NOT_IN_CURRENT_SQUAD'
    ]));
    expect(JSON.stringify(input)).toBe(original);
  });
  it('does not double count duplicate ledger IDs', () => {
    const report = reconcileRetention({ room, teams: [team], ledger: ledger([debit, debit]) });
    expect(report.ledgerStatus).toBe('UNAVAILABLE_OR_INVALID');
    expect(report.teams[0].actualRetentionEffect).toBeNull();
  });
  it('uses mini salary units and flags legacy selections', () => {
    const mini = { ...room, edition: '2026-mini', auctionType: 'mini' };
    const report = reconcileRetention({ room: mini, teams: [{ ...team, retentionCost: 100000000,
      retentionSelection: [{ ...player, salaryCrores: 10, simulatorRetentionPrice: undefined }] }] });
    expect(report.teams[0].expectedRetentionEffect).toBe(-100000000);
    expect(reconcileRetention({ room, teams: [{ ...team, retentionSelection: [], retainedPlayers: ['Legacy'] }] })
      .discrepancies[0].reason).toBe('LEGACY_RETENTION_SELECTION_MISSING');
  });
  it('reports an incorrect refund and missing refund from complete ledger evidence', () => {
    const removed = { ...team, retentionSelection: [], retainedPlayers: [], retentionCost: 0 };
    const missing = reconcileRetention({ room, teams: [removed], ledger: ledger([debit]) });
    const incorrect = reconcileRetention({ room, teams: [removed], ledger: ledger([
      debit, { ...debit, id: 'r1', kind: 'RETENTION_REFUND', delta: 100000000 }
    ]) });
    expect(missing.discrepancies.find(d => d.reason === 'RETENTION_LEDGER_TOTAL_DIFFERENCE').difference).toBe(-180000000);
    expect(incorrect.discrepancies.find(d => d.reason === 'RETENTION_LEDGER_TOTAL_DIFFERENCE').difference).toBe(-80000000);
  });
  it('repeats identical results without mutating ledger or historical inputs', () => {
    const input = { room, teams: [{ ...team, squad: [] }], ledger: ledger([debit]) };
    const before = JSON.stringify(input);
    const first = reconcileRetention(input);
    expect(first.discrepancies.some(d => d.reason === 'RETAINED_PLAYER_NOT_IN_CURRENT_SQUAD')).toBe(true);
    expect(reconcileRetention(input)).toEqual(first);
    expect(JSON.stringify(input)).toBe(before);
  });
});
