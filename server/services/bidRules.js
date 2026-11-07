const RUPEES_PER_LAKH = 100_000;

function bidIncrement(currentBid) {
  const current = Number(currentBid) || 0;
  if (current < 10_000_000) return 2_000_000;
  if (current < 100_000_000) return 5_000_000;
  return 10_000_000;
}

function openingBid(basePriceLakhs) {
  const base = Number(basePriceLakhs);
  if (!Number.isFinite(base) || base < 0) return 0;
  return Math.round(base * RUPEES_PER_LAKH);
}

function nextBidAmount(currentBid, basePriceLakhs) {
  const current = Number(currentBid) || 0;
  return current <= 0 ? openingBid(basePriceLakhs) : current + bidIncrement(current);
}

function isValidBidAmount(newBid, currentBid, basePriceLakhs) {
  const bid = Number(newBid);
  return Number.isSafeInteger(bid) && bid > 0 && bid === nextBidAmount(currentBid, basePriceLakhs);
}

function isValidCounterBid(newBid, currentBid) {
  const bid = Number(newBid);
  const current = Number(currentBid);
  return Number.isSafeInteger(bid) && Number.isSafeInteger(current) && bid >= nextBidAmount(current, 0);
}

module.exports = { RUPEES_PER_LAKH, bidIncrement, openingBid, nextBidAmount, isValidBidAmount, isValidCounterBid };
