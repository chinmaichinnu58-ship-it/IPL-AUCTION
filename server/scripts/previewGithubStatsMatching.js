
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

  // OS means overseas, not a specific country.
  if (value === "os" || !value) return null;

  return value;
}

async function runAudit() {
  try {
    if (!fs.existsSync(SOURCE_FILE)) {
      throw new Error("Statistics JSON file not found.");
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

    const auctionMap = new Map();

    for (const player of auctionPlayers) {
      const key = normalize(player.name);

      if (!auctionMap.has(key)) auctionMap.set(key, []);

      auctionMap.get(key).push(player);
    }

    const exact = [];
    const aliasesFound = [];
    const ambiguous = [];
    const mismatches = [];
    const unmatched = [];

    const matchedIds = new Set();

    for (const sourcePlayer of source.players || []) {
      let candidates =
        auctionMap.get(normalize(sourcePlayer.name)) || [];

      let matchType = "Exact";

      if (!candidates.length && aliases[sourcePlayer.name]) {
        candidates =
          auctionMap.get(normalize(aliases[sourcePlayer.name])) || [];

        matchType = "Alias";
      }

      if (!candidates.length) {
        unmatched.push(sourcePlayer.name);
        continue;
      }

      const sourceCountry = normalizeCountry(sourcePlayer.country);

      if (sourceCountry) {
        candidates = candidates.filter(
          p => normalizeCountry(p.country) === sourceCountry
        );
      }

      if (!candidates.length) {
        mismatches.push(sourcePlayer.name);
        continue;
      }

      if (candidates.length > 1) {
        ambiguous.push({
          name: sourcePlayer.name,
          matches: candidates.map(p => ({
            name: p.name,
            country: p.country,
            auctionNumber: p.auctionNumber
          }))
        });
        continue;
      }

      const player = candidates[0];

      const result = {
        sourceName: sourcePlayer.name,
        databaseName: player.name,
        country: player.country,
        auctionNumber: player.auctionNumber,
        availableStats: Object.keys(
          sourcePlayer.stats || {}
        ).join(", ")
      };

      if (matchType === "Exact") exact.push(result);
      else aliasesFound.push(result);

      matchedIds.add(String(player._id));
    }

    const unmatchedAuction = auctionPlayers.filter(
      p => !matchedIds.has(String(p._id))
    );

    console.log("\n========== FINAL MATCHING REPORT ==========");
    console.log("Source players:", source.players.length);
    console.log("Auction players:", auctionPlayers.length);
    console.log("Exact matches:", exact.length);
    console.log("Alias matches:", aliasesFound.length);
    console.log("Total confirmed matches:", exact.length + aliasesFound.length);
    console.log("Unmatched source:", unmatched.length);
    console.log("Unmatched auction:", unmatchedAuction.length);
    console.log("Ambiguous matches:", ambiguous.length);
    console.log("Country mismatches:", mismatches.length);

    console.log("\n========== ALIAS MATCHES ==========");
    console.table(aliasesFound);

    console.log("\n========== AMBIGUOUS MATCHES ==========");
    console.dir(ambiguous, { depth: null });

    console.log("\n========== UNMATCHED SOURCE ==========");
    console.log(unmatched);

    console.log("\n========== UNMATCHED AUCTION ==========");
    console.log(unmatchedAuction.map(p => ({
      name: p.name,
      auctionNumber: p.auctionNumber
    })));

    console.log("\nREAD-ONLY AUDIT COMPLETE — NO DATABASE CHANGES.");

  } catch (error) {
    console.error("AUDIT ERROR:", error.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState) {
      await mongoose.disconnect();
    }
  }
}

runAudit();
