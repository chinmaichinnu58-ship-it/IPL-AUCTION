const mongoose = require("mongoose");
const fs = require("fs");
require("dotenv").config();

const Player = require("../models/Player");

async function run() {
  await mongoose.connect(process.env.MONGO_URI);

  const file = JSON.parse(
    fs.readFileSync(
      "server/data/career-stats/ipl_2025_auction_sets_574.json",
      "utf8"
    )
  );

  const auctionPlayers = Array.isArray(file) ? file : file.players;
  const dbPlayers = await Player.find().lean();

  const normalize = name =>
    name.toLowerCase().replace(/[^a-z0-9]/g, "");

  const dbNames = new Set(dbPlayers.map(p => normalize(p.name)));
  const matched = auctionPlayers.filter(p => dbNames.has(normalize(p.name)));
  const unmatched = auctionPlayers.filter(p => !dbNames.has(normalize(p.name)));

  console.log("\n====== SET MATCHING PREVIEW ======");
  console.log("Auction file records:", auctionPlayers.length);
  console.log("MongoDB records:", dbPlayers.length);
  console.log("Matched:", matched.length);
  console.log("Unmatched:", unmatched.length);

  console.log("\nUnmatched names:");
  unmatched.forEach(p => console.log(p.name));

  console.log("\nPreview complete. NO DATABASE CHANGES MADE.");

  await mongoose.disconnect();
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});