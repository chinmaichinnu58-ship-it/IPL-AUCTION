const express = require("express");
const router = express.Router();
const { createRoomSessionMiddleware } = require("../services/sessionAuth");
const requireRoomSession = createRoomSessionMiddleware();
const controller = require("../controllers/franchiseExit.controller");

router.get("/:roomId/dashboard", requireRoomSession, controller.getDashboard);
router.get("/:roomId/host-audit", requireRoomSession, controller.getHostAudit);
router.post("/:roomId/:teamName/exit", requireRoomSession, controller.beginExit);
router.post("/:roomId/:teamName/retry", requireRoomSession, controller.retryExit);
router.put("/:roomId/:teamName/custom", requireRoomSession, controller.saveCustomLineup);
router.post("/:roomId/:teamName/custom/analyse", requireRoomSession, controller.analyseCustomLineup);
router.post("/:roomId/:teamName/lock", requireRoomSession, controller.lockLineup);
router.post("/:roomId/:teamName/reopen", requireRoomSession, controller.reopenLineup);
router.put("/:roomId/:teamName/locked-impact", requireRoomSession, controller.updateImpactAfterLock);
router.put("/:roomId/:teamName/player-classification", requireRoomSession, controller.verifyPlayerClassification);

module.exports = router;
