const megaAuction = require("../data/career-stats/ipl_2025_auction_sets_574.json");
const { get2026AuctionPlayers } = require("./auctionEdition");

const normalizeName = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const countryCodes = Object.freeze({
  "india": "IND", "west indies": "WI", "england": "ENG", "australia": "AUS", "new zealand": "NZL",
  "south africa": "RSA", "sri lanka": "SRI", "bangladesh": "BAN", "afghanistan": "AFG", "ireland": "IRE",
  "zimbabwe": "ZIM", "netherlands": "NED", "scotland": "SCO", "united states": "USA", "usa": "USA",
  "united arab emirates": "UAE", "nepal": "NEP", "namibia": "NAM", "canada": "CAN", "papua new guinea": "PNG"
});
const profileMap = rows => new Map((rows || []).map(row => [normalizeName(row.name || row.playerName), row]));
const officialProfiles = {
  "2025-mega": profileMap(megaAuction.players),
  "2026-mini": profileMap(get2026AuctionPlayers())
};

function officialProfile(player, edition) {
  const source = officialProfiles[edition]?.get(normalizeName(player?.name || player?.playerName));
  if (!source || !String(source.country || "").trim()) return null;
  const role = String(source.role || source.specialism || "").trim();
  const country = String(source.country).trim();
  const isWicketkeeper = /wicket.?keeper|\bkeeper\b|\bWK\b/i.test(role);
  return {
    country,
    countryCode: countryCodes[country.toLowerCase()] || null,
    isOverseas: country.toLowerCase() !== "india",
    primaryRole: role || null,
    secondaryRole: null,
    role: role || null,
    isWicketkeeper,
    battingStyle: source.battingStyle || null,
    bowlingStyle: source.bowlingStyle || null,
    classificationSource: edition === "2026-mini" ? "2026 official auction catalog" : "2025 official auction list"
  };
}

module.exports = { officialProfile, normalizePlayerName: normalizeName };
