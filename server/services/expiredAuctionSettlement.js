// Reuse the same adjudication paths for automatic and manual settlement.
// Their persisted state claims and sale transactions arbitrate duplicate calls.
async function settleExpiredAuction(controller, app, { roomId, playerId, teamName, amount }) {
  const handler = amount > 0 ? controller.markSold : controller.markUnsold;
  let status = 200;
  let body;
  const response = {
    status(code) { status = code; return this; },
    json(value) { body = value; return this; }
  };
  await handler({ app, body: { roomId, playerId, teamName, amount } }, response);
  if (status >= 400) throw new Error(body?.message || 'Auction settlement failed.');
  return body;
}

module.exports = { settleExpiredAuction };
