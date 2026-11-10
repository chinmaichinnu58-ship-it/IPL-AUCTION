const express = require('express');
const router = express.Router();
const lobbyController = require('../controllers/lobby.controller');
const { createRoomSessionMiddleware } = require('../services/sessionAuth');
const requireHostSession = createRoomSessionMiddleware({ hostOnly: true });

router.get('/:roomId', lobbyController.getLobby);
router.post('/:roomId/fill-ai-bots', requireHostSession, lobbyController.fillAiBots);

module.exports = router;
