const Team = require("../models/Team");
const ratings = require("../services/ratingRepository");
const { rateFranchise } = require("../services/franchiseRating");
const { canonicalName } = require("../services/globalPlayerIdentity");

exports.getAuctionPlayerRating = (req, res) => {
  const rating = ratings.byAuctionNumber(req.params.auctionNumber);
  if (!rating) return res.status(404).json({ message: "No manual overall rating is available for this catalog record." });
  return res.json(rating);
};

exports.getRatingByName = (req, res) => {
  const rating = ratings.byName(req.query.name);
  if (!rating) return res.status(404).json({ message: "No manual overall rating is available for this player." });
  return res.json(rating);
};

exports.getRatingsBatch = (req, res) => {
  const bodyPlayers = Array.isArray(req.body?.players) ? req.body.players : [];
  const rawNames = Array.isArray(req.body?.names)
    ? req.body.names
    : String(req.query?.names || "").split(",").map(v => v.trim()).filter(Boolean);

  const items = bodyPlayers.length
    ? bodyPlayers
    : rawNames.map(name => ({ name }));

  const result = {};
  for (const entry of items) {
    const playerObj = typeof entry === "string" ? { name: entry } : (entry || {});
    const rawName = String(playerObj.playerName || playerObj.name || "").trim();
    if (!rawName && playerObj.auctionNumber == null && playerObj.catalogId == null) continue;
    const lookupKey = canonicalName(rawName || String(playerObj.catalogId || playerObj.auctionNumber));
    const found = ratings.lookupPlayer(playerObj) || (rawName ? ratings.byName(rawName) : null);
    result[lookupKey] = found || null;
  }

  return res.status(200).json({ ratings: result });
};

exports.getRankings = (_req, res) => {
  const rows = ratings.all()
    .filter(row => row.ratings && row.ratings.overall !== null && row.ratings.overall !== undefined)
    .sort((left, right) => right.ratings.overall - left.ratings.overall);
  return res.json({ methodologyVersion: rows[0]?.methodologyVersion || "manual-overall-v1.0", rankings: rows });
};

exports.getRoomFranchiseRankings = async (req, res) => {
  try {
    const teams = await Team.find({ roomId: req.params.roomId }).lean();
    if (!teams.length) return res.status(404).json({ message: "No franchises found for this room." });
    const rankings = teams.map(team => ({
      teamName: team.teamName,
      ...rateFranchise((team.squad || []).map(player => ({ ...player, rating: ratings.lookupPlayer(player) })))
    })).sort((left, right) => (right.overallFranchiseRating ?? -1) - (left.overallFranchiseRating ?? -1));
    rankings.forEach((team, index) => { team.rank = index + 1; });
    return res.json({
      roomId: req.params.roomId,
      rankings,
      methodology: "Manual player overall scores only; franchise score is the average of all valid rated squad players. Unrated players are excluded."
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};
