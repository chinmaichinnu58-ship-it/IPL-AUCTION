const express = require("express");
const router = express.Router();
const auctionController = require("../controllers/auction.controller");
const { createRoomSessionMiddleware } = require('../services/sessionAuth');
const requireRoomSession = createRoomSessionMiddleware();
const requireHostSession = createRoomSessionMiddleware({ hostOnly: true });

// Standard Auction State Routes (Now requiring Room ID)
router.get("/current/:roomId", auctionController.getCurrentPlayer);
router.get("/current-set/:roomId", auctionController.getCurrentSet);
router.get("/counts/:roomId", auctionController.getAuctionCounts);
router.get("/pool/:roomId", auctionController.getRoomPlayerPool);
router.get("/players/:roomId", auctionController.getRoomPlayerPool);
router.post("/next-set", requireHostSession, auctionController.nextSet);
router.post("/start", auctionController.startNewAuction);

// 🔥 NEW: Route to lock teams
router.post("/claim-team", auctionController.claimTeam);

// Adjudication Routes (Room ID is passed inside req.body for these)
router.post("/sold", requireHostSession, auctionController.markSold);
router.post("/unsold", requireHostSession, auctionController.markUnsold);

// Auction Mode Route (Now requiring Room ID)
router.get("/mode/:roomId", auctionController.getAuctionMode);

router.get("/retention/:roomId", auctionController.getRetentionLobby);
router.get("/auction/retention/:roomId", auctionController.getRetentionLobby);
router.post("/retention/save", requireRoomSession, auctionController.saveCustomRetention);
router.post("/auction/retention/save", requireRoomSession, auctionController.saveCustomRetention);
router.post("/retention/auto-bots", requireHostSession, auctionController.autoBotRetention);
router.post("/auction/retention/auto-bots", requireHostSession, auctionController.autoBotRetention);
router.post("/retention/confirm", requireRoomSession, auctionController.confirmRetention);
router.post("/auction/retention/confirm", requireRoomSession, auctionController.confirmRetention);
router.post("/retention/finalize", requireHostSession, auctionController.finalizeRetention);
router.post("/auction/retention/finalize", requireHostSession, auctionController.finalizeRetention);

// RTM Endpoints
router.post("/rtm/decision", requireRoomSession, auctionController.submitRTMDecision);
router.post("/auction/rtm/decision", requireRoomSession, auctionController.submitRTMDecision);
router.post("/rtm/counter-bid", requireRoomSession, auctionController.submitRTMCounterBid);
router.post("/auction/rtm/counter-bid", requireRoomSession, auctionController.submitRTMCounterBid);
router.post("/rtm/final-decision", requireRoomSession, auctionController.submitRTMFinalDecision);
router.post("/auction/rtm/final-decision", requireRoomSession, auctionController.submitRTMFinalDecision);
router.get("/rtm/status/:roomId", auctionController.getRTMStatus);
router.get("/auction/rtm/status/:roomId", auctionController.getRTMStatus);

module.exports = router;
