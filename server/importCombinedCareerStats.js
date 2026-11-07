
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

async function importCareerStats() {
  try {
    const apply = process.argv.includes("--apply");

    const data = JSON.parse(
      fs.readFileSync(filePath, "utf8")
    );

    // Deduplicate player names, retaining the first record.
    const uniquePlayers = new Map();

    for (const player of data.players) {
      const key = player.playerName.trim().toLowerCase();

      if (!uniquePlayers.has(key)) {
        uniquePlayers.set(key, player);
      }
    }

    const players = [...uniquePlayers.values()];

    await mongoose.connect(process.env.MONGO_URI);

    const existing = await CareerStats.find().lean();

    const existingMap = new Map(
      existing.map(player => [
        player.playerName.trim().toLowerCase(),
        player
      ])
    );

    const operations = [];

    let newRecords = 0;
    let updatedRecords = 0;
    let skipped = 0;
    let filledFields = 0;

    for (const player of players) {
      if (player.statsSource === "NO_DATA_AVAILABLE") {
        skipped++;
        continue;
      }

      const key = player.playerName.trim().toLowerCase();
      const old = existingMap.get(key);

      const update = {};

      // Preserve existing populated values.
      for (const field of fields) {
        const incoming = player[field];

        if (incoming === null || incoming === undefined) {
          continue;
        }

        if (
          !old ||
          old[field] === null ||
          old[field] === undefined
        ) {
          update[field] = incoming;
          filledFields++;
        }
      }

      // Add source information only when it is missing.
      if (!old?.statsSource && player.statsSource) {
        update.statsSource = player.statsSource;
      }

      if (!old?.statsVerification && player.statsVerification) {
        update.statsVerification = player.statsVerification;
      }

      if (!old) {
        update.playerName = player.playerName;
        newRecords++;
      } else if (Object.keys(update).length > 0) {
        updatedRecords++;
      }

      if (Object.keys(update).length > 0) {
        operations.push({
          updateOne: {
            // Use the actual existing name to avoid case-related duplicates.
            filter: old
              ? { _id: old._id }
              : { playerName: player.playerName },

            update: { $set: update },
            upsert: !old
          }
        });
      }
    }

    console.log("\n========== CAREER STATS IMPORT ==========");
    console.log("Original rows:", data.players.length);
    console.log("Unique players:", players.length);
    console.log("Duplicate rows removed:", data.players.length - players.length);
    console.log("New records:", newRecords);
    console.log("Existing records to update:", updatedRecords);
    console.log("Fields to fill:", filledFields);
    console.log("Players skipped:", skipped);
    console.log("Operations prepared:", operations.length);

    if (!apply) {
      console.log("\nPREVIEW ONLY. No database changes made.");
      console.log("Use --apply to perform the import.");
      return;
    }

    console.log("\nApplying import to MongoDB...");

    if (operations.length > 0) {
      const result = await CareerStats.bulkWrite(
        operations,
        { ordered: false }
      );

      console.log("Inserted records:", result.upsertedCount);
      console.log("Updated records:", result.modifiedCount);
    }

    console.log(
      "Final CareerStats records:",
      await CareerStats.countDocuments()
    );

    console.log("\nCAREER STATS IMPORT COMPLETED!");

  } catch (error) {
    console.error("Career stats import failed:", error);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

importCareerStats();
