function catalogIdFor(player = {}) {
  const value = player.catalogId ?? player.auctionNumber ?? player.serialNumber;
  return value === '' || value == null || !Number.isFinite(Number(value)) ? null : Number(value);
}

function auctionRecordFilter({ roomId, player, nameField = 'name' }) {
  const name = String(player?.name || player?.playerName || '').trim();
  const catalogId = catalogIdFor(player);
  if (catalogId == null) return { roomId, [nameField]: name };
  return {
    roomId,
    $or: [
      { catalogId },
      // Older auction records predate catalog IDs. Keep those records
      // protected by their stored name while new records use stable IDs.
      { catalogId: null, [nameField]: name }
    ]
  };
}

module.exports = { catalogIdFor, auctionRecordFilter };
