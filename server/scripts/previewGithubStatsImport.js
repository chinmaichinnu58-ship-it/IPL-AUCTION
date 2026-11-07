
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

const SOURCE_FILE = path.join(
  __dirname,
  "../data/career-stats/github_ipl_players_stats_source.json"
);

const REPORT_FILE = path.join(
  __dirname,
  "../data/career-stats/github_stats_import_preview.json"
);

const aliases = {
  "Mohammed Shami": "Mohammad Shami",
  "Mohammed Siraj": "Mohammad Siraj",
  "Mitch Marsh": "Mitchell Marsh",
  "Mitch Santner": "Mitchell Santner",
  "Gurnoor Brar": "Gurnoor Singh Brar",
  "Khaleel Ahmed": "Syed Khaleel Ahmed",
  "Thangarasu Natarajan": "T. Natarajan",
  "AM Ghazanfar": "Allah Ghazanfar",
  "Vyshak Vijaykumar": "Vijaykumar Vyshak",
  "Ravichandran Smaran": "Smaran Ravichandran"
};

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]/g, "");
}

function normalizeCountry(country) {
  const value = normalize(country);

  if (["ind", "india"].includes(value)) return "india";
  if (value === "os" || !value) return null;

  return value;
}

function validNumber(value) {
  if (value === null || value === undefined || value === "") {
    return undefined;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : undefined;
}

function buildStats(source) {
  const raw = source.stats || {};
  const stats = {};

  const battingPresent =
    raw.runs !== undefined ||
    raw.sr !== undefined ||
    raw.hs !== undefined;

  const bowlingPresent =
    raw.wickets !== undefined ||
    raw.econ !== undefined ||
    raw.bb !== undefined;

  const mapping = {
    matches: "matches",
    runs: "runs",
    highestScore: "hs",
    strikeRate: "sr",
    wickets: "wickets",
    economy: "econ"
  };

  for (const [target, original] of Object.entries(mapping)) {
    const value = validNumber(raw[original]);

    if (value !== undefined) {
      stats[target] = value;
    }
  }

  // The source field "avg" has different meanings.
  // Do not guess when a player has both batting and bowling stats.
  const average = validNumber(raw.avg);

  if (average !== undefined) {
    if (battingPresent && !bowlingPresent) {
      stats.average = average;
    } else if (bowlingPresent && !battingPresent) {
      stats.bowlingAverage = average;
    }
  }

  return stats;
}

async function preview() {
  try {
    if (!fs.existsSync(SOURCE_FILE)) {
      throw new Error("GitHub statistics JSON file not found.");
    }

    const source = JSON.parse(
      fs.readFileSync(SOURCE_FILE, "utf8")
    );

    await mongoose.connect(process.env.MONGO_URI);

    console.log("MongoDB connected:", mongoose.connection.name);

    const auctionPlayers = await Player.find(
      {},
      { name: 1, country: 1, auctionNumber: 1 }
    ).lean();

    const existingStats = await PlayerStats.find({}).lean();

    const auctionMap = new Map();

    for (const player of auctionPlayers) {
      const key = normalize(player.name);

      if (!auctionMap.has(key)) auctionMap.set(key, []);

      auctionMap.get(key).push(player);
    }

    const existingMap = new Map(
      existingStats.map(s => [
        normalize(s.playerName),
        s
      ])
    );

    const candidates = [];
    const ambiguous = [];
    const unmatched = [];

    for (const sourcePlayer of source.players || []) {
      let matches =
        auctionMap.get(normalize(sourcePlayer.name)) || [];

      let matchType = "Exact";

      if (!matches.length && aliases[sourcePlayer.name]) {
        matches =
          auctionMap.get(normalize(aliases[sourcePlayer.name])) || [];

        matchType = "Alias";
      }

      if (!matches.length) {
        unmatched.push(sourcePlayer.name);
        continue;
      }

      const sourceCountry = normalizeCountry(sourcePlayer.country);

      if (sourceCountry) {
        matches = matches.filter(
          p => normalizeCountry(p.country) === sourceCountry
        );
      }

      if (matches.length !== 1) {
        ambiguous.push(sourcePlayer.name);
        continue;
      }

      const player = matches[0];
      const stats = buildStats(sourcePlayer);

      candidates.push({
        playerName: player.name,
        auctionNumber: player.auctionNumber,
        country: player.country,
        matchType,
        stats
      });
    }

    const newRecords = [];
    const existingRecords = [];

    for (const candidate of candidates) {
      if (existingMap.has(normalize(candidate.playerName))) {
        existingRecords.push(candidate);
      } else {
        newRecords.push(candidate);
      }
    }

    const report = {
      sourcePlayers: source.players.length,
      auctionPlayers: auctionPlayers.length,
      confirmedCandidates: candidates.length,
      newRecords,
      existingRecords,
      ambiguous,
      unmatched,
      warning:
        "Preview only. Existing records are not overwritten. " +
        "The source average is skipped when batting and bowling " +
        "statistics are both present."
    };

    fs.writeFileSync(
      REPORT_FILE,
      JSON.stringify(report, null, 2),
      "utf8"
    );

    console.log("\n========== IMPORT PREVIEW ==========");
    console.log("Auction players:", auctionPlayers.length);
    console.log("Confirmed candidates:", candidates.length);
    console.log("New records:", newRecords.length);
    console.log("Existing records needing review:", existingRecords.length);
    console.log("Ambiguous / duplicate matches:", ambiguous.length);
    console.log("Unmatched source players:", unmatched.length);

    console.log("\n========== SAMPLE NEW RECORDS ==========");
    console.dir(newRecords.slice(0, 10), { depth: null });

    console.log("\n========== SAMPLE EXISTING RECORDS ==========");
    console.dir(existingRecords.slice(0, 10), { depth: null });

    console.log("\nReport saved:", REPORT_FILE);
    console.log("\nPREVIEW COMPLETE — NO DATABASE CHANGES MADE.");

  } catch (error) {
    console.error("PREVIEW FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState) {
      await mongoose.disconnect();
    }
  }
}

preview();
