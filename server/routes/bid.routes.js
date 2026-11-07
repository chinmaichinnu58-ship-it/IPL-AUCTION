const express = require("express");
const router = express.Router();

const {
  placeBid,
  getBids,
  getWinner,
  sellPlayer
} = require("../controllers/bid.controller");

router.post("/", placeBid);

router.get("/", getBids);

router.get("/winner/:playerName", getWinner);

router.post("/sell/:playerName", sellPlayer);

module.exports = router;