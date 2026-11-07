const express = require('express');
const router = express.Router();
const { getRoomAnalysis } = require('../controllers/analysis.controller');
router.get('/:roomId', getRoomAnalysis);
module.exports = router;
