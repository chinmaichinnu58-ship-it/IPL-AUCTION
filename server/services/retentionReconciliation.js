const { RETENTION_RULES } = require('../retention/RetentionRules');
const { salaryCroresToRupees } = require('./auctionEdition');
const { normalizePlayerName } = require('./playerProfile');

const money = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const idOf = p => String(p?.playerId || '').trim();
const nameOf = p => normalizePlayerName(p?.playerName || p?.name || '');

// Reports evidence only. No database writes or balance corrections are performed.
function reconcileRetention({ room, teams = [], trades = [], ledger = null }) {
  const discrepancies = [];
  const summaries = [];
  const ownersById = new Map(), ownersByName = new Map();
  const addOwner = (map, key, team) => {
    if (key) map.set(key, [...(map.get(key) || []), team]);
  };
  for (const team of teams) for (const player of team.squad || []) {
    addOwner(ownersById, idOf(player), team.teamName);
    addOwner(ownersByName, nameOf(player), team.teamName);
  }
  const traded = new Set(trades.filter(t => t.status === 'accepted')
    .flatMap(t => [...(t.offeredPlayers || []), ...(t.requestedPlayers || [])]).map(String));
  const entries = (ledger?.entries || []).filter(e => e.roomId === room.roomCode);
  const seenEntries = new Set();
  let ledgerUsable = Boolean(ledger);
  for (const entry of entries) {
    if (!entry.id || seenEntries.has(entry.id) || !Number.isSafeInteger(entry.delta)) {
      ledgerUsable = false;
      discrepancies.push({ reason: 'INVALID_OR_DUPLICATE_LEDGER_ENTRY', team: entry.teamName || null,
        playerId: entry.playerId || null, ledgerId: entry.id || null,
        expectedEffect: null, actualEffect: null, difference: null,
        recommendedCorrection: 'Resolve the ledger export ambiguity before calculating balances.' });
    }
    seenEntries.add(entry.id);
  }
  const retainedById = new Map();
  for (const team of teams) for (const player of team.retentionSelection || []) {
    addOwner(retainedById, idOf(player) || nameOf(player), team.teamName);
  }
  for (const team of teams) {
    const selection = [...(team.retentionSelection || [])].sort((a, b) =>
      Number(a.retentionOrder || 0) - Number(b.retentionOrder || 0));
    let expectedTotal = 0, completePrices = true, cappedIndex = 0;
    if (!selection.length && (team.retainedPlayers || []).length) {
      completePrices = false;
      discrepancies.push({ team: team.teamName, playerId: null,
        historicalRetention: { retainedPlayers: team.retainedPlayers },
        expectedEffect: null, actualEffect: null, difference: null,
        reason: 'LEGACY_RETENTION_SELECTION_MISSING',
        recommendedCorrection: 'Recover the original selection and pricing records.' });
    }
    for (const player of selection) {
      const playerId = idOf(player);
      const name = nameOf(player);
      const issue = (reason, expectedEffect, actualEffect, recommendedCorrection, extra = {}) => {
        discrepancies.push({
          team: team.teamName, playerId: playerId || null, playerName: player.playerName || player.name || null,
          historicalRetention: { simulatorRetentionPrice: player.simulatorRetentionPrice ?? null,
            historicalRetentionPrice: player.historicalRetentionPrice ?? null, salaryCrores: player.salaryCrores ?? null },
          expectedEffect, actualEffect,
          difference: expectedEffect === null || actualEffect === null ? null : actualEffect - expectedEffect,
          reason, recommendedCorrection, ...extra
        });
      };
      let expectedPrice = null;
      if (room.edition === '2026-mini') {
        if (player.salaryCrores != null && Number.isFinite(Number(player.salaryCrores))) {
          expectedPrice = money(salaryCroresToRupees(player.salaryCrores));
        }
      } else if (room.auctionType === 'mega' && ['OFFICIAL_2025', 'CUSTOM_2024'].includes(room.retentionMode)) {
        const category = String(player.cappedStatus || '').toLowerCase();
        if (category === 'capped') expectedPrice = money(RETENTION_RULES.CAPPED_SLABS[cappedIndex++]);
        else if (category === 'uncapped' && String(player.country || '').toLowerCase() === 'india') {
          expectedPrice = RETENTION_RULES.UNCAPPED_INDIAN_PRICE;
        }
      }
      const storedPrice = money(player.simulatorRetentionPrice);
      if (expectedPrice !== null && storedPrice !== null && expectedPrice !== storedPrice) {
        issue('RETENTION_PRICE_MISMATCH', -expectedPrice, -storedPrice,
          'Check the applicable edition and original selection order before correcting the recorded price.');
      }
      const price = expectedPrice ?? storedPrice;
      if (price === null) {
        completePrices = false;
        issue('PRICE_UNVERIFIABLE', null, null, 'Obtain the original pricing record and applicable rules.');
      } else expectedTotal += price;
      if (!playerId) issue('LEGACY_PLAYER_ID_MISSING', null, null, 'Resolve the player against the original catalog before any correction.');
      if ((retainedById.get(playerId || name) || []).length > 1) {
        issue('DUPLICATE_RETENTION_IDENTITY', null, null, 'Compare original records to distinguish duplicate ownership from legacy name collisions.');
      }
      const owners = playerId ? ownersById.get(playerId) : ownersByName.get(name);
      if (!owners?.includes(team.teamName)) {
        issue('RETAINED_PLAYER_NOT_IN_CURRENT_SQUAD', null, null,
          traded.has(playerId) ? 'Review the accepted trade history before changing ownership.' :
            'Check subsequent transfers and legacy identity mappings before changing ownership.',
          { currentOwners: owners || [], acceptedTradeReferencesPlayer: traded.has(playerId) });
      }
      if (ledgerUsable && ledger?.completeRetention && playerId && price !== null) {
        const related = entries.filter(e => e.teamName === team.teamName && e.playerId === playerId &&
          ['RETENTION_DEBIT', 'RETENTION_REFUND', 'RETENTION_CORRECTION'].includes(e.kind));
        const actual = related.reduce((sum, e) => sum + e.delta, 0);
        if (actual !== -price) issue('RETENTION_LEDGER_DIFFERENCE', -price, actual,
          'Review the ledger and original selection history; calculate a separately approved adjustment.',
          { ledgerEntryIds: related.map(e => e.id) });
      }
    }
    const recordedCost = money(team.retentionCost);
    if (completePrices && recordedCost !== null && expectedTotal !== recordedCost) {
      discrepancies.push({ team: team.teamName, playerId: null, historicalRetention: { retentionCost: recordedCost },
        expectedEffect: -expectedTotal, actualEffect: -recordedCost, difference: expectedTotal - recordedCost,
        reason: 'RECORDED_RETENTION_COST_MISMATCH',
        recommendedCorrection: 'Reconcile the selection and recorded cost against the original ledger.' });
    }
    const teamEntries = entries.filter(e => e.teamName === team.teamName);
    const retentionEntries = teamEntries.filter(e => ['RETENTION_DEBIT', 'RETENTION_REFUND', 'RETENTION_CORRECTION'].includes(e.kind));
    const actualRetentionEffect = ledgerUsable && ledger?.completeRetention
      ? retentionEntries.reduce((sum, e) => sum + e.delta, 0) : null;
    if (completePrices && actualRetentionEffect !== null && actualRetentionEffect !== -expectedTotal) {
      discrepancies.push({ team: team.teamName, playerId: null,
        historicalRetention: { ledgerEntryIds: retentionEntries.map(e => e.id) },
        expectedEffect: -expectedTotal, actualEffect: actualRetentionEffect,
        difference: actualRetentionEffect + expectedTotal, reason: 'RETENTION_LEDGER_TOTAL_DIFFERENCE',
        recommendedCorrection: 'Review duplicate debits, removed selections and missing refunds against the source ledger.' });
    }
    const opening = ledgerUsable && ledger?.completePurse ? money(ledger.openingBalances?.[team.teamName]) : null;
    const expectedPurse = opening === null ? null : opening + teamEntries.reduce((sum, e) => sum + e.delta, 0);
    if (expectedPurse !== null && money(team.purse) !== null && expectedPurse !== team.purse) {
      discrepancies.push({ team: team.teamName, playerId: null, historicalRetention: null,
        expectedEffect: expectedPurse, actualEffect: team.purse, difference: team.purse - expectedPurse,
        reason: 'PURSE_LEDGER_DIFFERENCE',
        recommendedCorrection: 'Reconcile all purse transactions before considering an approved adjustment.' });
    }
    summaries.push({ team: team.teamName, expectedRetentionEffect: completePrices ? -expectedTotal : null,
      recordedRetentionCost: recordedCost, actualRetentionEffect, currentPurse: money(team.purse), expectedPurse });
  }
  return { roomId: room.roomCode, mode: 'READ_ONLY', currency: 'INR',
    ledgerStatus: !ledgerUsable ? 'UNAVAILABLE_OR_INVALID' : ledger.completeRetention ? 'RETENTION_DECLARED_COMPLETE' : 'INCOMPLETE',
    limitations: ['Ledger completeness is supplied by the operator and is not independently verified.',
      'Current squad ownership may differ after trades or other transfers.',
      'Without a complete ledger, historical deductions and refunds cannot be established.'],
    teams: summaries, discrepancies };
}

module.exports = { reconcileRetention };
