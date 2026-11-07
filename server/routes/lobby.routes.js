const express = require('express');
const router = express.Router();
const lobbyController = require('../controllers/lobby.controller');

router.get('/:roomId', lobbyController.getLobby);

module.exports = router;
