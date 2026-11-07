
require("dotenv").config();

const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");
const Player = require("../models/Player");

const DATA_PATH = path.join(
  __dirname,
  "../data/career-stats/ipl_2025_auction_sets_574.json"
);

const BACKUP_DIR = path.join(
  __dirname,
  "../data/career-stats"
);

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function playerKey(player) {
  return `${normalize(player.name)}|${normalize(player.country)}`;
}

async function run() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    const fileData = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
    const auctionPlayers = fileData.players || fileData;

    const dbPlayers = await Player.find({}).lean();

    console.log("Auction JSON records:", auctionPlayers.length);
    console.log("MongoDB records:", dbPlayers.length);

    if (auctionPlayers.length !== 574 || dbPlayers.length !== 574) {
      throw new Error("Record count mismatch. Update cancelled.");
    }

    // Group auction records by player identity.
    const sourceGroups = new Map();

    for (const player of auctionPlayers) {
      const key = playerKey(player);

      if (!sourceGroups.has(key)) sourceGroups.set(key, []);
      sourceGroups.get(key).push(player);
    }

    // Group MongoDB records by the same identity.
    const dbGroups = new Map();

    for (const player of dbPlayers) {
      const key = playerKey(player);

      if (!dbGroups.has(key)) dbGroups.set(key, []);
      dbGroups.get(key).push(player);
    }

    // Validate every player's duplicate count before changing anything.
    const allKeys = new Set([
      ...sourceGroups.keys(),
      ...dbGroups.keys()
    ]);

    for (const key of allKeys) {
      const sourceCount = sourceGroups.get(key)?.length || 0;
      const dbCount = dbGroups.get(key)?.length || 0;

      if (sourceCount !== dbCount) {
        throw new Error(
          `Identity count mismatch for ${key}: JSON=${sourceCount}, DB=${dbCount}. Update cancelled.`
        );
      }
    }

    // Back up every Player document before updating.
    fs.mkdirSync(BACKUP_DIR, { recursive: true });

    const backupPath = path.join(
      BACKUP_DIR,
      `players-before-auction-sets-${Date.now()}.json`
    );

    fs.writeFileSync(
      backupPath,
      JSON.stringify(dbPlayers, null, 2)
    );

    console.log("Backup created:", backupPath);

    const operations = [];

    for (const [key, sourceRecords] of sourceGroups) {
      const databaseRecords = dbGroups.get(key);

      // Stable matching for duplicate player records.
      const sortedSource = [...sourceRecords].sort(
        (a, b) => Number(a.auctionNumber) - Number(b.auctionNumber)
      );

      const sortedDatabase = [...databaseRecords].sort(
        (a, b) => String(a._id).localeCompare(String(b._id))
      );

      sortedSource.forEach((source, index) => {
        operations.push({
          updateOne: {
            filter: { _id: sortedDatabase[index]._id },
            update: {
              $set: {
                setName: source.setName,
                setNumber: Number(source.setNumber),
                auctionNumber: Number(source.auctionNumber)
              }
            }
          }
        });
      });
    }

    const result = await Player.bulkWrite(operations);

    console.log("\nUPDATE RESULT");
    console.log("Matched:", result.matchedCount);
    console.log("Modified:", result.modifiedCount);

    const updated = await Player.find({})
      .sort({ auctionNumber: 1 })
      .select("name setName setNumber auctionNumber")
      .lean();

    console.log("\nFIRST 15 AUCTION PLAYERS");
    console.table(updated.slice(0, 15));

    console.log("\nDUPLICATE PLAYER CHECK");
    console.table(
      updated.filter(p =>
        ["Akash Singh", "Himanshu Singh"].includes(p.name)
      )
    );

    console.log("\nSUCCESS: Auction sets updated.");
    console.log("Backup preserved. Existing stats and base prices untouched.");

  } catch (error) {
    console.error("\nUPDATE FAILED:", error.message);
  } finally {
    await mongoose.disconnect();
  }
}

run();
