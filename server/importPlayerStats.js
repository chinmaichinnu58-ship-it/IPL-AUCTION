
const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const PlayerStats = require("./models/PlayerStats");

async function importStats() {
  try {
    console.log("Connecting to MongoDB...");

    require("node:dns").setServers(["1.1.1.1", "8.8.8.8"]);

    await mongoose.connect(process.env.MONGO_URI);
    console.log("MongoDB connected:", mongoose.connection.name);

    const filePath = path.join(__dirname, "data", "Stats.json");
    const statsData = JSON.parse(fs.readFileSync(filePath, "utf8"));

    const operations = [];

    for (const [playerName, seasons] of Object.entries(statsData)) {
      const s = seasons["2024"];
      if (!s) continue;

      const battingRuns = Array.isArray(s.Bt_Runs) ? s.Bt_Runs : [];
      const battingBalls = Array.isArray(s.Bt_Balls) ? s.Bt_Balls : [];
      const bowlingWickets = Array.isArray(s.Bw_Wickets)
        ? s.Bw_Wickets
        : [];

      const sum = (arr) =>
        arr.reduce((total, value) => total + (Number(value) || 0), 0);

      const highestScore =
        battingRuns.length > 0 ? Math.max(...battingRuns) : null;

      const fifties = battingRuns.filter(
        (runs) => runs >= 50 && runs < 100
      ).length;

      const hundreds = battingRuns.filter((runs) => runs >= 100).length;

      const wickets = Array.isArray(s.Bw_Wickets)
        ? sum(bowlingWickets)
        : typeof s.Bw_Wickets === "number"
          ? s.Bw_Wickets
          : null;

      const stats = {
        playerName: playerName.trim(),
        matches: s.Total_Matches ?? null,
        runs: s.Total_Bt_Runs ?? null,
        highestScore,
        average: s.Bt_Avg ?? null,
        strikeRate: s.Bt_strike_rate ?? null,
        fifties,
        hundreds,
        fours: Array.isArray(s.Bt_four) ? sum(s.Bt_four) : null,
        sixes: Array.isArray(s.Bt_six) ? sum(s.Bt_six) : null,
        wickets,
        economy: s.Bw_economy ?? null,
        bowlingAverage: null,
        bowlingStrikeRate: null,
        maidens: null,
        fourWicketHauls: null,
        fiveWicketHauls: null,
        catches: null,
        stumpings: null
      };

      operations.push({
        updateOne: {
          filter: { playerName: stats.playerName },
          update: { $set: stats },
          upsert: true
        }
      });
    }

    console.log("Statistics ready:", operations.length);

    if (operations.length > 0) {
      const result = await PlayerStats.bulkWrite(operations, {
        ordered: false
      });

      console.log("New statistics inserted:", result.upsertedCount);
      console.log("Existing statistics updated:", result.modifiedCount);
    }

    console.log(
      "Total statistics records:",
      await PlayerStats.countDocuments()
    );

    console.log("Statistics import completed!");
  } catch (error) {
    console.error("Statistics import failed:", error);
  } finally {
    await mongoose.disconnect();
  }
}

importStats();
