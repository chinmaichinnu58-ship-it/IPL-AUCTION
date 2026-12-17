async function cancelPendingTrades(TradeModel, roomId, respondedAt = new Date(), session = null) {
  const result = await TradeModel.updateMany(
    { roomId, status: 'pending' },
    { $set: { status: 'cancelled', respondedAt } },
    session ? { session } : {}
  );
  return Number(result.modifiedCount ?? result.nModified ?? 0);
}

module.exports = { cancelPendingTrades };
