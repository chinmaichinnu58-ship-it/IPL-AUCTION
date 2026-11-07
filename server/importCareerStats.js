
const mongoose = require("mongoose");
const csv = require("csv-parser");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const CareerStats = require("./models/CareerStats");

const csvPath = path.join(
  __dirname,
  "data",
  "cricket_data_2026.csv"
);

function toNumber(value) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }

  const num = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(num) ? num : null;
}

function sum(values) {
  return values.reduce((total, value) => total + (value || 0), 0);
}

function average(values) {
  const valid = values.filter(value => value !== null);

  if (!valid.length) return null;

  return Number(
    (sum(valid) / valid.length).toFixed(2)
  );
}

async function importCareerStats() {
  try {
    console.log("Reading career statistics CSV...");

    require("node:dns").setServers(["1.1.1.1", "8.8.8.8"]);

    const playerMap = new Map();

    await new Promise((resolve, reject) => {
      fs.createReadStream(csvPath)
        .pipe(csv())
        .on("data", row => {
          const playerName = String(row.Player_Name || "").trim();
          const year = String(row.Year || "").trim();

          if (!playerName || !year || year.toLowerCase() === "no stats") {
            return;
          }

          if (!playerMap.has(playerName)) {
            playerMap.set(playerName, {
              playerName,
              matches: 0,
              innings: 0,
              notOuts: 0,
              runs: 0,
              highestScore: null,
              hundreds: 0,
              fifties: 0,
              fours: 0,
              sixes: 0,
              wickets: 0,
              fourWicketHauls: 0,
              fiveWicketHauls: 0,
              catches: 0,
              stumpings: 0,
              battingAverages: [],
              strikeRates: [],
              economies: [],
              bowlingAverages: [],
              bowlingStrikeRates: [],
              seasonsPlayed: new Set()
            });
          }

          const player = playerMap.get(playerName);

          const matches = toNumber(row.Matches_Batted);
          const runs = toNumber(row.Runs_Scored);
          const highest = toNumber(
            String(row.Highest_Score || "").replace(/\*/g, "")
          );

          player.matches += matches ?? 0;
          player.innings += matches ?? 0;
          player.notOuts += toNumber(row.Not_Outs) ?? 0;
          player.runs += runs ?? 0;

          if (highest !== null) {
            player.highestScore =
              player.highestScore === null
                ? highest
                : Math.max(player.highestScore, highest);
          }

          player.hundreds += toNumber(row.Centuries) ?? 0;
          player.fifties += toNumber(row.Half_Centuries) ?? 0;
          player.fours += toNumber(row.Fours) ?? 0;
          player.sixes += toNumber(row.Sixes) ?? 0;

          player.wickets += toNumber(row.Wickets_Taken) ?? 0;
          player.fourWicketHauls += toNumber(row.Four_Wicket_Hauls) ?? 0;
          player.fiveWicketHauls += toNumber(row.Five_Wicket_Hauls) ?? 0;
          player.catches += toNumber(row.Catches_Taken) ?? 0;
          player.stumpings += toNumber(row.Stumpings) ?? 0;

          const battingAverage = toNumber(row.Batting_Average);
          const strikeRate = toNumber(row.Batting_Strike_Rate);
          const economy = toNumber(row.Economy_Rate);
          const bowlingAverage = toNumber(row.Bowling_Average);
          const bowlingStrikeRate = toNumber(row.Bowling_Strike_Rate);

          if (battingAverage !== null) player.battingAverages.push(battingAverage);
          if (strikeRate !== null) player.strikeRates.push(strikeRate);
          if (economy !== null) player.economies.push(economy);
          if (bowlingAverage !== null) player.bowlingAverages.push(bowlingAverage);
          if (bowlingStrikeRate !== null) player.bowlingStrikeRates.push(bowlingStrikeRate);

          player.seasonsPlayed.add(year);
        })
        .on("end", resolve)
        .on("error", reject);
    });

    console.log("Unique career players:", playerMap.size);

    await mongoose.connect(process.env.MONGO_URI);
    console.log("MongoDB connected:", mongoose.connection.name);

    const operations = [];

    for (const player of playerMap.values()) {
      const stats = {
        playerName: player.playerName,
        matches: player.matches,
        innings: player.innings,
        notOuts: player.notOuts,
        runs: player.runs,
        highestScore: player.highestScore,
        average: average(player.battingAverages),
        strikeRate: average(player.strikeRates),
        hundreds: player.hundreds,
        fifties: player.fifties,
        fours: player.fours,
        sixes: player.sixes,
        wickets: player.wickets,
        economy: average(player.economies),
        bowlingAverage: average(player.bowlingAverages),
        bowlingStrikeRate: average(player.bowlingStrikeRates),
        fourWicketHauls: player.fourWicketHauls,
        fiveWicketHauls: player.fiveWicketHauls,
        catches: player.catches,
        stumpings: player.stumpings,
        seasonsPlayed: player.seasonsPlayed.size
      };

      operations.push({
        updateOne: {
          filter: { playerName: stats.playerName },
          update: { $set: stats },
          upsert: true
        }
      });
    }

    if (operations.length) {
      const result = await CareerStats.bulkWrite(operations, {
        ordered: false
      });

      console.log("New career records:", result.upsertedCount);
      console.log("Updated career records:", result.modifiedCount);
    }

    console.log(
      "Total career records:",
      await CareerStats.countDocuments()
    );

    console.log("Career statistics import completed!");
  } catch (error) {
    console.error("Career statistics import failed:", error);
  } finally {
    await mongoose.disconnect();
  }
}

importCareerStats();
