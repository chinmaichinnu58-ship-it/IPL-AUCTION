const { RETENTION_RULES, calculateSimulatorRtmCards } = require('../retention/RetentionRules');
const { nationality } = require('./squadIdentity');

const normalizeName = value => String(value || '')
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

function validateAndPriceCustomRetentions(players = [], options = {}) {
  if (!Array.isArray(players)) return { valid: false, message: 'Retentions must be an array.' };
  const maxTotal = Number(options.maxTotal ?? 6);
  const maxCapped = Number(options.maxCapped ?? 4);
  const maxUncapped = Number(options.maxUncapped ?? 2);
  if (players.length > maxTotal) return { valid: false, message: `Maximum ${maxTotal} retained players are allowed.` };

  const names = players.map(player => normalizeName(player?.name || player?.playerName));
  if (names.some(name => !name)) return { valid: false, message: 'Every retained player must have a name.' };
  if (new Set(names).size !== names.length) return { valid: false, message: 'Duplicate players are not allowed.' };

  let cappedCount = 0;
  let uncappedCount = 0;
  let cappedCost = 0;
  let uncappedCost = 0;
  const pricedPlayers = [];

  for (const player of players) {
    const classification = String(player?.cappedStatus || '').trim().toLowerCase();
    const capped = classification === 'capped';
    const country = String(player?.country || '').trim();
    if (nationality(player) === null || !['capped', 'uncapped'].includes(classification)) return { valid: false, message: 'Player classification is missing or inconsistent.' };

    let price;
    if (capped) {
      cappedCount += 1;
      if (cappedCount > maxCapped) return { valid: false, message: `Maximum ${maxCapped} capped players are allowed for custom retention.` };
      price = RETENTION_RULES.CAPPED_SLABS[cappedCount - 1];
      if (!Number.isFinite(price)) return { valid: false, message: 'No retention price is configured for this capped player.' };
      cappedCost += price;
    } else {
      uncappedCount += 1;
      if (uncappedCount > maxUncapped) return { valid: false, message: `Maximum ${maxUncapped} uncapped players are allowed.` };
      if (nationality(player) && options.allowOverseasUncapped !== true) {
        return { valid: false, message: 'Uncapped overseas retention is disabled by the current auction configuration.' };
      }
      price = !nationality(player)
        ? RETENTION_RULES.UNCAPPED_INDIAN_PRICE
        : Number(options.overseasUncappedPrice ?? RETENTION_RULES.UNCAPPED_INDIAN_PRICE);
      if (!Number.isSafeInteger(price) || price < 0) return { valid: false, message: 'Uncapped retention price is not configured.' };
      uncappedCost += price;
    }
    if (player.simulatorRetentionPrice != null && Number(player.simulatorRetentionPrice) !== price) return { valid: false, message: 'Retention price does not match the configured slab.' };
    pricedPlayers.push({ ...player, simulatorRetentionPrice: price });
  }

  const totalDeduction = cappedCost + uncappedCost;
  if (totalDeduction > RETENTION_RULES.STARTING_PURSE) return { valid: false, message: 'Retention cost exceeds the starting purse.' };
  return {
    valid: true,
    players: pricedPlayers,
    budget: {
      cappedCount,
      uncappedCount,
      totalRetentions: players.length,
      cappedCost,
      uncappedCost,
      totalDeduction,
      remainingPurse: RETENTION_RULES.STARTING_PURSE - totalDeduction,
      remainingRtmCards: calculateSimulatorRtmCards(players.length)
    }
  };
}

module.exports = { normalizeName, validateAndPriceCustomRetentions };
