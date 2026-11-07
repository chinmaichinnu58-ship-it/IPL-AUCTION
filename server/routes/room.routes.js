const express = require("express");
const router = express.Router();

const {
  createRoom
} = require("../controllers/room.controller");

router.post("/create", createRoom);

module.exports = router;