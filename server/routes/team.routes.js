const express = require("express");
const router = express.Router();
const { createRoomSessionMiddleware } = require('../services/sessionAuth');
const requireRoomSession = createRoomSessionMiddleware();

const {
  getTeams,
  getAuctionTeamSummary,
  getTeamByName,
  getLineup,
  saveLineup,
  getSeasonCaptain,
  confirmSeasonCaptain
} = require("../controllers/team.controller");

// Public writes to team creation and purse balances are intentionally not exposed.
// Team and purse changes must flow through validated retention, auction, and trade operations.

// 🔥 MULTI-ROOM: Fetch ALL teams for a specific room
router.get("/:roomId", requireRoomSession, getTeams);
router.get("/:roomId/auction-summary", requireRoomSession, getAuctionTeamSummary);

// 🔥 MULTI-ROOM: Fetch a SPECIFIC team by name inside a specific room
router.get("/name/:teamName/:roomId", requireRoomSession, getTeamByName);
router.get('/:roomId/:teamName/lineup', requireRoomSession, getLineup);
router.put('/:roomId/:teamName/lineup', requireRoomSession, saveLineup);
router.get('/:roomId/:teamName/season-captain', requireRoomSession, getSeasonCaptain);
router.put('/:roomId/:teamName/season-captain', requireRoomSession, confirmSeasonCaptain);

module.exports = router;
