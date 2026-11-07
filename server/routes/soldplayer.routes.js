const express = require("express");
const router = express.Router();

const {
  getSoldPlayers
} = require("../controllers/soldPlayer.controller");

router.get("/", getSoldPlayers);

module.exports = router;