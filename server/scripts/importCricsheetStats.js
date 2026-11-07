
require("dotenv").config({
  path: require("path").join(__dirname, "../../.env")
});

const mongoose = require("mongoose");
const dns = require("node:dns");
const fs = require("fs");
const path = require("path");

const Player = require("../models/Player");
const PlayerStats = require("../models/PlayerStats");

dns.setServers(["1.1.1.1", "8.8.8.8"]);

const DATA_FILE = path.join(__dirname, "../../players.json");

// Verified name differences between Cricsheet and your database.
const aliases = {
  "R Ashwin": "Ravichandaran Ashwin",
  "AM Rahane": "Ajinkya Rahane",
  "B Kumar": "Bhuvneshwar Kumar",
  "PP Chawla": "Piyush Chawla",
  "YS Chahal": "Yuzvendra Chahal",
  "DA Warner": "David Warner",
  "MK Pandey": "Manish Pandey",
  "KH Pandya": "Krunal Pandya",
  "F du Plessis": "Faf Du Plessis",
  "DA Miller": "David Miller",
  "UT Yadav": "Umesh Yadav",
  "GJ Maxwell": "Glenn Maxwell",
  "RR Pant": "Rishabh Pant",
  "JC Buttler": "Jos Buttler",
  "Mohammed Shami": "Mohammad Shami",
  "N Rana": "Nitish Rana",
  "Mohammed Siraj": "Mohammad Siraj"
};

function normalize(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function number(value) {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

async function importCricsheetStats() {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      throw new Error(
        "players.json not found. Place players.json in your project root folder."
      );
    }

    const data = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    const cricsheetPlayers = data.players || [];

    console.log("Connecting to MongoDB...");
    await mongoose.connect(process.env.MONGO_URI);

    console.log("MongoDB connected:", mongoose.connection.name);

    const databasePlayers = await Player.find(
      {},
      { _id: 1, name: 1 }
    ).lean();

    console.log("\n========== MATCHING REPORT ==========");
    console.log("Cricsheet players:", cricsheetPlayers.length);
    console.log("Auction database records:", databasePlayers.length);

    // Keep every database record. Duplicate names are not deleted.
    const databaseNameMap = new Map();

    for (const player of databasePlayers) {
      const key = normalize(player.name);

      if (key && !databaseNameMap.has(key)) {
        databaseNameMap.set(key, player.name);
      }
    }

    const operations = [];
    const matchedNames = new Set();
    const matchedCricsheetNames = new Set();
    const aliasMatches = [];
    const unmatchedDatabaseNames = [];

    for (const sourcePlayer of cricsheetPlayers) {
      const sourceName = sourcePlayer.name;

      let targetName = databaseNameMap.get(normalize(sourceName));
      let matchType = "Exact";

      if (!targetName && aliases[sourceName]) {
        targetName = databaseNameMap.get(
          normalize(aliases[sourceName])
        );
        matchType = "Alias";
      }

      if (!targetName) continue;

      const batting = sourcePlayer.batting || {};
      const bowling = sourcePlayer.bowling || {};

      const wickets = number(bowling.wickets);
      const bowlingBalls = number(bowling.balls);

      const stats = {
        playerName: targetName,

        matches: number(sourcePlayer.matches),

        // Batting statistics
        runs: number(batting.runs),
        highestScore: number(batting.highestScore),
        average: number(batting.average),
        strikeRate: number(batting.strikeRate),
        fifties: number(batting.fifties),
        hundreds: number(batting.hundreds),
        fours: number(batting.fours),
        sixes: number(batting.sixes),

        // Bowling statistics
        wickets,
        economy: number(bowling.economy),
        bowlingAverage: number(bowling.average),
        bowlingStrikeRate:
          wickets > 0 ? bowlingBalls / wickets : 0,
        maidens: number(bowling.maidens),
        fourWicketHauls: number(bowling.fourWicketHauls),
        fiveWicketHauls: number(bowling.fiveWicketHauls)
      };

      operations.push({
        updateOne: {
          filter: { playerName: targetName },
          update: { $set: stats },
          upsert: true
        }
      });

      matchedNames.add(targetName);
      matchedCricsheetNames.add(sourceName);

      if (matchType === "Alias") {
        aliasMatches.push(`${sourceName} -> ${targetName}`);
      }
    }

    for (const player of databasePlayers) {
      if (!matchedNames.has(player.name)) {
        unmatchedDatabaseNames.push(player.name);
      }
    }

    console.log("Matched database player names:", matchedNames.size);
    console.log("Exact + alias matches:", operations.length);
    console.log("Alias matches:", aliasMatches.length);
    console.log(
      "Auction database names without matched stats:",
      unmatchedDatabaseNames.length
    );
    console.log(
      "Cricsheet players not in your auction database:",
      cricsheetPlayers.length - matchedCricsheetNames.size
    );

    console.log("\n========== ALIAS MATCHES ==========");
    aliasMatches.forEach((name) => console.log(name));

    console.log("\n========== DATABASE PLAYERS WITHOUT MATCHED STATS ==========");
    unmatchedDatabaseNames.forEach((name) => console.log(name));

    if (process.argv.includes("--apply")) {
      console.log("\nApplying statistics...");

      if (operations.length > 0) {
        const result = await PlayerStats.bulkWrite(operations, {
          ordered: false
        });

        console.log("\n========== IMPORT RESULT ==========");
        console.log("New statistics records:", result.upsertedCount);
        console.log("Updated statistics records:", result.modifiedCount);
        console.log(
          "Total PlayerStats records:",
          await PlayerStats.countDocuments()
        );
      }

      console.log("\nSTATISTICS IMPORT COMPLETED.");
    } else {
      console.log("\n========== DRY RUN ==========");
      console.log("No database records were modified.");
      console.log("If the matching report looks correct, run:");
      console.log("node server/scripts/importCricsheetStats.js --apply");
    }
  } catch (error) {
    console.error("\nImport failed:", error.message);
  } finally {
    await mongoose.disconnect();
  }
}

importCricsheetStats();
