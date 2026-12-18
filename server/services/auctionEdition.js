const auction2026 = require("../data/auctions/2026-mini/data/auctionPlayers.json");
const retained2026 = require("../data/auctions/2026-mini/data/retainedPlayers.json");
const { parseDateOfBirth } = require("./dateOfBirth");

const EDITIONS = Object.freeze({
  IPL_2025_MEGA: "2025-mega",
  IPL_2026_MINI: "2026-mini"
});
const MINI_STARTING_PURSE_CRORES = 125;
const MINI_STARTING_PURSE_RUPEES = MINI_STARTING_PURSE_CRORES * 10_000_000;

function resolveEdition(room) {
  if (room?.edition === EDITIONS.IPL_2026_MINI) return EDITIONS.IPL_2026_MINI;
  if (room?.edition === EDITIONS.IPL_2025_MEGA) return EDITIONS.IPL_2025_MEGA;
  // Legacy rooms were created before edition was stored. Preserve their existing behavior.
  return room?.auctionType === "mini" ? "legacy-mini" : EDITIONS.IPL_2025_MEGA;
}

function get2026AuctionPlayers() {
  return auction2026.players.map((player) => ({
    ...player,
    _id: `2026-${player.serialNumber}`,
    catalogId: player.serialNumber,
    name: player.name,
    role: player.specialism,
    basePrice: player.reservePriceLakh,
    setName: player.setCode,
    setNumber: player.setNumber,
    auctionNumber: player.serialNumber,
    cappedStatus: player.classification,
    dateOfBirth: parseDateOfBirth(player.dateOfBirth, { sourceFormat: "DMY" })
  }));
}

function get2026RetainedByTeam() {
  return retained2026.teams;
}

function salaryCroresToRupees(value) {
  const salary = Number(value);
  if (!Number.isFinite(salary) || salary < 0) throw new TypeError("Retained salary must be a non-negative INR crore value.");
  return Math.round(salary * 10_000_000);
}

module.exports = {
  EDITIONS,
  MINI_STARTING_PURSE_CRORES,
  MINI_STARTING_PURSE_RUPEES,
  resolveEdition,
  get2026AuctionPlayers,
  get2026RetainedByTeam,
  salaryCroresToRupees
};
