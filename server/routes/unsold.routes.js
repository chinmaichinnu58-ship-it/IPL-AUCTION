const express = require("express");
const router = express.Router();

const {
  addUnsoldPlayer,
  getUnsoldPlayers
} = require("../controllers/unsold.controller");

router.post("/", addUnsoldPlayer);

router.get("/", getUnsoldPlayers);

module.exports = router;