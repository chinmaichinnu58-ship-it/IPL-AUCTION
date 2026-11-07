
require("dotenv").config();
require("dns").setServers(["1.1.1.1", "8.8.8.8"]);

const mongoose = require("mongoose");
const PlayerStats = require("../models/PlayerStats");
const fs = require("fs");
const path = require("path");

async function previewImport() {
  try {
    const filePath = path.join(
      __dirname,
      "../data/career-stats/auction_574_combined_career_stats.json"
    );

    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));

    await mongoose.connect(process.env.MONGO_URI);
    console.log("MongoDB connected:", mongoose.connection.name);

    const existingStats = await PlayerStats.find({}).lean();

    const existingMap = new Map(
      existingStats.map((s) => [s.playerName.toLowerCase().trim(), s])
    );

    const candidates = new Map();

    for (const p of data.players) {
      if (
  !p.name ||
  !["CAREER_DATASET_MATCH", "YEARLY_DATASET_MATCH"].includes(p.statsStatus)
) {
  continue;
}

      const name = p.name.trim();
      const key = name.toLowerCase();

      const stats = {
        playerName: name,
        runs: p.runs,
        highestScore: p.highestScore,
        average: p.battingAverage,
        strikeRate: p.battingStrikeRate,
        fifties: p.fifties,
        hundreds: p.hundreds,
        fours: p.fours,
        sixes: p.sixes,
        wickets: p.wickets,
        economy: p.economy,
        bowlingAverage: p.bowlingAverage,
        bowlingStrikeRate: p.bowlingStrikeRate,
        catches: p.catches,
        stumpings: p.stumpings
      };

      // Do not replace missing values with zero.
      for (const field of Object.keys(stats)) {
        if (stats[field] === null || stats[field] === undefined) {
          delete stats[field];
        }
      }

      // Keep one statistics record per player name.
      if (!candidates.has(key)) {
        candidates.set(key, stats);
      }
    }

    let newRecords = 0;
    let existingRecords = 0;

    for (const [key, stats] of candidates) {
      if (existingMap.has(key)) {
        existingRecords++;
      } else {
        newRecords++;
      }
    }

    console.log("\n========== DRY RUN REPORT ==========");
    console.log("Auction player records:", data.players.length);
    console.log("Matched unique stats candidates:", candidates.size);
    console.log("Existing PlayerStats records:", existingStats.length);
    console.log("New records that could be inserted:", newRecords);
    console.log("Existing records that need review:", existingRecords);
    console.log("Unmatched auction records:",
      data.players.filter(p => p.statsStatus === "UNMATCHED").length
    );

    console.log("\nSample candidates:");
    console.log([...candidates.values()].slice(0, 5));

    console.log("\nDRY RUN COMPLETE - NO DATABASE CHANGES MADE");

  } catch (error) {
    console.error("ERROR:", error.message);
  } finally {
    await mongoose.disconnect();
  }
}

previewImport();
