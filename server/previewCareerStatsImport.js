const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const CareerStats = require("./models/CareerStats");

const filePath = path.join(
  __dirname,
  "data",
  "career-stats",
  "ipl_574_combined_player_stats.json"
);

const fields = [
  "matches", "innings", "notOuts", "runs", "highestScore",
  "average", "strikeRate", "hundreds", "fifties", "fours",
  "sixes", "wickets", "economy", "bowlingAverage",
  "bowlingStrikeRate", "fourWicketHauls", "fiveWicketHauls",
  "catches", "stumpings", "seasonsPlayed"
];

async function dryRun() {
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    await mongoose.connect(process.env.MONGO_URI);

    const existing = await CareerStats.find().lean();
    const existingMap = new Map(
      existing.map(p => [p.playerName.trim().toLowerCase(), p])
    );

    let newPlayers = 0;
    let existingPlayers = 0;
    let fieldsToFill = 0;
    let skipped = 0;

    const sourceCounts = {};
    const samples = [];

    for (const player of data.players) {
      const source = player.statsSource;
      sourceCounts[source] = (sourceCounts[source] || 0) + 1;

      if (source === "NO_DATA_AVAILABLE") {
        skipped++;
        continue;
      }

      const old = existingMap.get(
        player.playerName.trim().toLowerCase()
      );

      if (!old) {
        newPlayers++;
        fieldsToFill += fields.filter(
          field => player[field] !== null &&
                   player[field] !== undefined
        ).length;

        if (samples.length < 5) {
          samples.push({
            player: player.playerName,
            action: "NEW RECORD",
            source
          });
        }
        continue;
      }

      existingPlayers++;

      const missing = fields.filter(
        field =>
          (old[field] === null || old[field] === undefined) &&
          player[field] !== null &&
          player[field] !== undefined
      );

      fieldsToFill += missing.length;

      if (samples.length < 10 && missing.length > 0) {
        samples.push({
          player: player.playerName,
          action: "FILL MISSING FIELDS",
          fields: missing
        });
      }
    }

    console.log("\n========== CAREER STATS DRY RUN ==========");
    console.log("Incoming players:", data.players.length);
    console.log("Existing database records:", existing.length);
    console.log("New player records:", newPlayers);
    console.log("Existing players to merge:", existingPlayers);
    console.log("Players skipped (no data):", skipped);
    console.log("Missing fields that can be filled:", fieldsToFill);
    console.log("Incoming source counts:", sourceCounts);
    console.log("\nSample proposed changes:");
    console.log(JSON.stringify(samples, null, 2));
    console.log("\nDRY RUN ONLY. NO DATABASE RECORDS WERE CHANGED.");
    console.log("==========================================\n");

  } catch (error) {
    console.error("Dry run failed:", error.message);
  } finally {
    await mongoose.disconnect();
  }
}

dryRun();
