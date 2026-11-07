const express = require("express");
const router = express.Router();

const {
  exportTeamReport
} = require("../controllers/report.controller");

// 🔥 MULTI-ROOM FIX: Added /:roomId
router.get("/:teamName/:roomId", exportTeamReport);

module.exports = router;