const express = require("express");
const { getAuctionPlayerRating, getRatingByName, getRankings, getRoomFranchiseRankings } = require("../controllers/rating.controller");
const router = express.Router();
router.get("/auction/:auctionNumber", getAuctionPlayerRating);
router.get("/lookup", getRatingByName);
router.get("/rankings", getRankings);
router.get("/franchises/:roomId", getRoomFranchiseRankings);
module.exports = router;
