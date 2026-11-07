
const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs");

require("dotenv").config({
  path: path.resolve(__dirname, "../../.env")
});

const Player = require("../models/Player");
const PlayerStats = require("../models/PlayerStats");

const DATA_FILE = path.resolve(
  __dirname,
  "../data/career-stats/auction_574_combined_career_stats.json"
);

const ALLOWED_STATUSES = [
  "CAREER_DATASET_MATCH",
  "YEARLY_DATASET_MATCH"
];

// The source does not provide matches.
// Do not invent or calculate that field.
const FIELD_MAPPING = {
  runs: "runs",
  highestScore: "highestScore",
  average: "battingAverage",
  strikeRate: "battingStrikeRate",
  fifties: "fifties",
  hundreds: "hundreds",
  fours: "fours",
  sixes: "sixes",
  wickets: "wickets",
  economy: "economy",
  bowlingAverage: "bowlingAverage",
  bowlingStrikeRate: "bowlingStrikeRate",
  catches: "catches",
  stumpings: "stumpings"
};

function normalizeName(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function validNumber(value) {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    typeof value === "boolean"
  ) {
    return false;
  }

  return Number.isFinite(Number(value));
}

function isMissing(value) {
  return (
    value === null ||
    value === undefined ||
    (typeof value === "string" && value.trim() === "")
  );
}

function getMappedStats(record) {
  const mapped = {};

  for (const [databaseField, sourceField] of Object.entries(FIELD_MAPPING)) {
    const value = record[sourceField];

    if (validNumber(value)) {
      mapped[databaseField] = Number(value);
    }
  }

  return mapped;
}

// Accept a record if at least one available statistic is positive.
// This does not require a matches field.
function hasUsableStats(stats) {
  return Object.values(stats).some(
    value => validNumber(value) && Number(value) > 0
  );
}

function compareStats(existing, incoming) {
  let same = 0;
  let conflicts = 0;
  let missing = 0;

  for (const [field, value] of Object.entries(incoming)) {
    const oldValue = existing[field];

    if (isMissing(oldValue)) {
      missing++;
    } else if (Number(oldValue) === value) {
      same++;
    } else {
      conflicts++;
    }
  }

  return { same, conflicts, missing };
}

async function main() {
  try {
    const APPLY = process.argv.includes("--apply");

    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI missing from root .env file.");
    }

    if (!fs.existsSync(DATA_FILE)) {
      throw new Error("Career statistics JSON file not found.");
    }

    await mongoose.connect(process.env.MONGO_URI);

    console.log("\nMongoDB connected:", mongoose.connection.name);
    console.log("Mode:", APPLY ? "APPLY" : "DRY RUN");

    // Check every statistic field before allowing new inserts.
    if (APPLY) {
      const schemaFields = [
        ...Object.keys(FIELD_MAPPING),
        "matches"
      ];

      const incorrectDefaults = schemaFields.filter(field => {
        const schemaPath = PlayerStats.schema.path(field);
        return !schemaPath || schemaPath.defaultValue !== null;
      });

      if (incorrectDefaults.length > 0) {
        throw new Error(
          "STOP: These PlayerStats fields must have default: null: " +
          incorrectDefaults.join(", ")
        );
      }
    }

    const sourceData = JSON.parse(
      fs.readFileSync(DATA_FILE, "utf8")
    );

    const sourceRecords = Array.isArray(sourceData)
      ? sourceData
      : sourceData.players;

    if (!Array.isArray(sourceRecords)) {
      throw new Error("Invalid JSON structure.");
    }

    const auctionPlayers = await Player.find({})
      .select("name")
      .lean();

    const existingStats = await PlayerStats.find({}).lean();

    console.log("Source records:", sourceRecords.length);
    console.log("Auction master records:", auctionPlayers.length);
    console.log("Existing PlayerStats records:", existingStats.length);

    const auctionNameCounts = new Map();

    for (const player of auctionPlayers) {
      const key = normalizeName(player.name);

      if (key) {
        auctionNameCounts.set(
          key,
          (auctionNameCounts.get(key) || 0) + 1
        );
      }
    }

    const existingByName = new Map();

    for (const stat of existingStats) {
      existingByName.set(
        normalizeName(stat.playerName),
        stat
      );
    }

    const seenSourceNames = new Set();
    const candidates = [];

    const skipped = {
      unmatched: 0,
      unusable: 0,
      ambiguous: 0,
      duplicateSource: 0,
      invalidStatus: 0
    };

    let newRecords = 0;
    let existingRecordsReviewed = 0;
    let missingFields = 0;
    let conflictingValues = 0;
    let sameValues = 0;

    for (const record of sourceRecords) {
      // Correct source property: name
      const name = record.name;
      const key = normalizeName(name);

      if (!key) {
        skipped.unmatched++;
        continue;
      }

      if (seenSourceNames.has(key)) {
        skipped.duplicateSource++;
        continue;
      }

      seenSourceNames.add(key);

      // Correct source property: statsStatus
      if (!ALLOWED_STATUSES.includes(record.statsStatus)) {
        if (record.statsStatus === "NO_MATCH_FOUND") {
          skipped.unmatched++;
        } else {
          skipped.invalidStatus++;
        }
        continue;
      }

      // Never guess between duplicate auction players.
      if ((auctionNameCounts.get(key) || 0) > 1) {
        skipped.ambiguous++;
        continue;
      }

      if (!auctionNameCounts.has(key)) {
        skipped.unmatched++;
        continue;
      }

      const mappedStats = getMappedStats(record);

      if (!hasUsableStats(mappedStats)) {
        skipped.unusable++;
        continue;
      }

      const existing = existingByName.get(key);

      if (!existing) {
        newRecords++;

        candidates.push({
          name,
          type: "NEW",
          stats: mappedStats,
          source: record.statsSource || "Unknown",
          year: record.statsThroughYear || null
        });

        continue;
      }

      existingRecordsReviewed++;

      const comparison = compareStats(existing, mappedStats);

      missingFields += comparison.missing;
      conflictingValues += comparison.conflicts;
      sameValues += comparison.same;

      const fieldsToFill = {};

      for (const [field, value] of Object.entries(mappedStats)) {
        if (isMissing(existing[field])) {
          fieldsToFill[field] = value;
        }
      }

      if (Object.keys(fieldsToFill).length > 0) {
        candidates.push({
          name,
          type: "UPDATE_MISSING_FIELDS",
          stats: fieldsToFill,
          source: record.statsSource || "Unknown",
          year: record.statsThroughYear || null
        });
      }
    }

    console.log("\n========== IMPORT PREVIEW ==========");

    console.log("Usable unique candidates:", candidates.length);
    console.log("New records:", newRecords);
    console.log("Existing records reviewed:", existingRecordsReviewed);
    console.log("Missing fields that can be filled:", missingFields);
    console.log("Conflicting values preserved:", conflictingValues);
    console.log("Matching values:", sameValues);

    console.log("\n========== SKIPPED RECORDS ==========");

    console.log("Unmatched:", skipped.unmatched);
    console.log("Unusable / zero-only:", skipped.unusable);
    console.log("Ambiguous duplicate names:", skipped.ambiguous);
    console.log("Duplicate source records:", skipped.duplicateSource);
    console.log("Invalid statuses:", skipped.invalidStatus);

    console.log("\n========== SAMPLE CANDIDATES ==========");

    candidates.slice(0, 20).forEach((candidate, index) => {
      console.log(`\n${index + 1}. ${candidate.name}`);
      console.log("Type:", candidate.type);
      console.log("Source:", candidate.source);
      console.log("Year:", candidate.year);
      console.log("Statistics:", candidate.stats);
    });

    if (!APPLY) {
      console.log(
        "\nDRY RUN COMPLETE. NO DATABASE RECORDS WERE MODIFIED."
      );
      return;
    }

    if (candidates.length === 0) {
      console.log("\nNo safe candidates to import.");
      return;
    }

    console.log("\n========== APPLYING IMPORT ==========");

    let inserted = 0;
    let updated = 0;
    let failed = 0;

    for (const candidate of candidates) {
      try {
        if (candidate.type === "NEW") {
          const newStats = {
            playerName: candidate.name,
            matches: null
          };

          // Keep all unavailable statistics null.
          for (const field of Object.keys(FIELD_MAPPING)) {
            newStats[field] = null;
          }

          Object.assign(newStats, candidate.stats);

          await PlayerStats.create(newStats);
          inserted++;
        } else {
          const existing = await PlayerStats.findOne({
            playerName: candidate.name
          });

          if (!existing) {
            console.log("Skipped missing record:", candidate.name);
            continue;
          }

          let changed = false;

          for (const [field, value] of Object.entries(candidate.stats)) {
            if (isMissing(existing[field])) {
              existing[field] = value;
              changed = true;
            }
          }

          if (changed) {
            await existing.save();
            updated++;
          }
        }
      } catch (error) {
        failed++;
        console.error(
          `Failed: ${candidate.name} - ${error.message}`
        );
      }
    }

    console.log("\n========== IMPORT RESULT ==========");
    console.log("New records inserted:", inserted);
    console.log("Existing records updated:", updated);
    console.log("Failed records:", failed);

  } catch (error) {
    console.error("\nIMPORT ERROR:", error.message);
  } finally {
    await mongoose.disconnect();
    console.log("\nMongoDB disconnected.");
  }
}

main();
