
require("dotenv").config({
  path: require("path").join(__dirname, "../../.env")
});

const mongoose = require("mongoose");
const dns = require("node:dns");
const fs = require("fs");
const path = require("path");
const Player = require("../models/Player");

dns.setServers(["1.1.1.1", "8.8.8.8"]);

const SOURCE_FILE = path.join(
  __dirname,
  "../data/career-stats/github_ipl_players_stats_source.json"
);

function normalize(name) {
  return String(name || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]/g, "");
}

async function audit() {
  try {
    if (!fs.existsSync(SOURCE_FILE)) {
      throw new Error("GitHub stats JSON not found: " + SOURCE_FILE);
    }

    const source = JSON.parse(
      fs.readFileSync(SOURCE_FILE, "utf8")
    );

    const sourcePlayers = source.players || [];

    await mongoose.connect(process.env.MONGO_URI);

    console.log("MongoDB connected:", mongoose.connection.name);

    const auctionPlayers = await Player.find(
      {},
      { _id: 1, name: 1, country: 1, auctionNumber: 1 }
    ).lean();

    const auctionByName = new Map();

    for (const player of auctionPlayers) {
      const key = normalize(player.name);

      if (!auctionByName.has(key)) {
        auctionByName.set(key, []);
      }

      auctionByName.get(key).push(player);
    }

    const matched = [];
    const unmatchedSource = [];
    const ambiguous = [];

    for (const sourcePlayer of sourcePlayers) {
      const matches =
        auctionByName.get(normalize(sourcePlayer.name)) || [];

      if (matches.length === 1) {
        matched.push({
          source: sourcePlayer,
          auction: matches[0]
        });
      } else if (matches.length > 1) {
        ambiguous.push({
          sourceName: sourcePlayer.name,
          auctionMatches: matches.map(p => ({
            name: p.name,
            country: p.country,
            auctionNumber: p.auctionNumber
          }))
        });
      } else {
        unmatchedSource.push(sourcePlayer.name);
      }
    }

    const matchedNames = new Set(
      matched.map(item => normalize(item.source.name))
    );

    const unmatchedAuction = auctionPlayers.filter(
      p => !matchedNames.has(normalize(p.name))
    );

    const fieldCounts = {};

    for (const player of sourcePlayers) {
      for (const [field, value] of Object.entries(
        player.stats || {}
      )) {
        if (
          value !== null &&
          value !== undefined &&
          value !== ""
        ) {
          fieldCounts[field] = (fieldCounts[field] || 0) + 1;
        }
      }
    }

    console.log("\n========== GITHUB STATS AUDIT ==========");
    console.log("Source players:", sourcePlayers.length);
    console.log("Auction players:", auctionPlayers.length);
    console.log("Exact unique-name matches:", matched.length);
    console.log("Unmatched source players:", unmatchedSource.length);
    console.log("Auction players without source stats:", unmatchedAuction.length);
    console.log("Ambiguous matches:", ambiguous.length);

    console.log("\n========== STATISTICS COVERAGE ==========");

    console.table(
      Object.entries(fieldCounts).map(([field, count]) => ({
        field,
        recordsWithValue: count,
        totalSourceRecords: sourcePlayers.length
      }))
    );

    console.log("\n========== SAMPLE MATCHES ==========");

    console.table(
      matched.slice(0, 15).map(({ source, auction }) => ({
        player: source.name,
        auctionNumber: auction.auctionNumber,
        country: auction.country,
        statsFields: Object.keys(source.stats || {}).join(", ")
      }))
    );

    console.log("\nUNMATCHED SOURCE PLAYERS:");
    console.log(unmatchedSource);

    console.log("\nUNMATCHED AUCTION PLAYERS:");
    console.log(unmatchedAuction.map(p => p.name));

    if (ambiguous.length) {
      console.log("\nAMBIGUOUS MATCHES:");
      console.dir(ambiguous, { depth: null });
    }

    console.log(
      "\nREAD-ONLY AUDIT COMPLETE — NO DATABASE CHANGES MADE."
    );

  } catch (error) {
    console.error("AUDIT FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState) {
      await mongoose.disconnect();
    }
  }
}

audit();
