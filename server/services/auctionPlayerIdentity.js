function catalogIdFor(player = {}) {
  const value = player.catalogId ?? player.auctionNumber ?? player.serialNumber;
  return value === '' || value == null || !Number.isFinite(Number(value)) ? null : Number(value);
}

function auctionRecordFilter({ roomId, player, nameField = 'name' }) {
  const name = String(player?.name || player?.playerName || '').trim();
  const catalogId = catalogIdFor(player);
  if (catalogId == null) return { roomId, [nameField]: name };
  // When a stable catalog/auction ID exists, never fall back to the name:
  // the 2025 catalog contains distinct players with identical display names.
  // Historical records without an ID continue to use an exact-name match.
  return { roomId, catalogId };
}

module.exports = { catalogIdFor, auctionRecordFilter };
