require("dotenv").config();

const mongoose = require("mongoose");
const Player = require("../models/Player");
const PlayerStats = require("../models/PlayerStats");

async function auditPlayerStats() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("Connected to MongoDB");

    const players = await Player.find().lean();
    const statsRecords = await PlayerStats.find().lean();

    const statsMap = new Map(
      statsRecords.map((s) => [
        s.playerName.trim().toLowerCase(),
        s
      ])
    );

    let available = 0;
    let missing = 0;
    let partial = 0;

    const missingPlayers = [];

    for (const player of players) {
      const stats = statsMap.get(player.name.trim().toLowerCase());

      if (!stats || Number(stats.matches || 0) === 0) {
        missing++;
        missingPlayers.push(player.name);
        continue;
      }

      available++;

      const fields = [
        "runs",
        "highestScore",
        "average",
        "strikeRate",
        "wickets",
        "economy"
      ];

      const filled = fields.filter(
        (field) => stats[field] !== null &&
          stats[field] !== undefined &&
          stats[field] !== 0
      ).length;

      if (filled < fields.length) partial++;
    }

    console.log("\n========== PLAYER STATS AUDIT ==========");
    console.log("Total player records:", players.length);
    console.log("PlayerStats records:", statsRecords.length);
    console.log("Players with match data:", available);
    console.log("Players with missing match data:", missing);
    console.log("Players with some zero/missing fields:", partial);
    console.log("========================================");

    console.log("\nPlayers without match data:");
    missingPlayers.forEach((name) => console.log("-", name));

  } catch (error) {
    console.error("Audit error:", error.message);
  } finally {
    await mongoose.disconnect();
  }
}

auditPlayerStats();