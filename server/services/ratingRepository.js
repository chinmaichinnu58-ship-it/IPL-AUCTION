const fs = require("fs");
const path = require("path");
const { normalise, canonicalName } = require("./globalPlayerIdentity");

let cache = null;
function load() {
  if (cache) return cache;
  const directory = path.join(__dirname, "..", "data", "global-t20-ratings");
  const payload = JSON.parse(fs.readFileSync(path.join(directory, "global-t20-ratings.json"), "utf8"));
  const ratings = payload.ratings || [];
  const identities = JSON.parse(fs.readFileSync(path.join(directory, "canonical-player-identities.json"), "utf8"));
  const linksByCanonicalId = new Map();
  for (const link of identities.sourceLinks || []) {
    const links = linksByCanonicalId.get(link.canonicalPlayerId) || [];
    links.push(link);
    linksByCanonicalId.set(link.canonicalPlayerId, links);
  }
  const byAuctionNumber = new Map();
  const byName = new Map();
  for (const rating of ratings) {
    const record = { ...rating, sourceLinks: linksByCanonicalId.get(rating.canonicalPlayerId) || rating.sourceLinks || [] };
    const nameKey = canonicalName(record.playerName || "");
    const nameMatches = byName.get(nameKey) || [];
    nameMatches.push(record);
    byName.set(nameKey, nameMatches);
    for (const link of record.sourceLinks) {
      if (link.sourceType === "2025_AUCTION_CATALOG") {
        byAuctionNumber.set(String(link.sourceRecordId).replace("2025-auction-", ""), record);
      }
    }
  }
  cache = { ratings, byAuctionNumber, byName };
  return cache;
}

function byAuctionNumber(auctionNumber) {
  return load().byAuctionNumber.get(String(auctionNumber)) || null;
}
function byName(name) {
  const matches = load().byName.get(canonicalName(name || "")) || [];
  return matches.length === 1 ? matches[0] : null;
}
function lookupPlayer(player = {}) {
  const auctionNumber = player.auctionNumber ?? player.catalogId;
  if (auctionNumber != null) return byAuctionNumber(auctionNumber);
  const candidates = load().byName.get(canonicalName(player.playerName || player.name || "")) || [];
  const country = normalise(player.country);
  const role = normalise(player.role);
  const compatible = candidates.filter(candidate => candidate.sourceLinks.some(item =>
    item.originalName === (player.playerName || player.name) &&
    (!country || normalise(item.originalCountry) === country) &&
    (!role || normalise(item.originalRole) === role)
  ));
  return compatible.length === 1 ? compatible[0] : (candidates.length === 1 ? candidates[0] : null);
}
function all() { return load().ratings; }
module.exports = { byAuctionNumber, byName, lookupPlayer, all };
