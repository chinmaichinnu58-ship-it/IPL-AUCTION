
require("dotenv").config({
  path: require("path").join(__dirname, "../../.env")
});

const mongoose = require("mongoose");
const dns = require("node:dns");
const fs = require("fs");
const path = require("path");
const PlayerStats = require("../models/PlayerStats");

dns.setServers(["1.1.1.1", "8.8.8.8"]);

const REPORT = path.join(
  __dirname,
  "../data/career-stats/github_stats_import_preview.json"
);

async function run() {
  try {
    if (!fs.existsSync(REPORT)) {
      throw new Error("Import preview JSON not found. Run preview first.");
    }

    const report = JSON.parse(fs.readFileSync(REPORT, "utf8"));

    await mongoose.connect(process.env.MONGO_URI);
    console.log("MongoDB connected:", mongoose.connection.name);

    const existing = await PlayerStats.find({}).lean();

    const existingMap = new Map(
      existing.map(p => [
        String(p.playerName).toLowerCase().trim(),
        p
      ])
    );

    let same = 0;
    let different = 0;
    let missing = 0;

    const conflicts = [];
    const missingFields = [];
    const suspiciousZeroRecords = [];

    const candidates = [
      ...(report.newRecords || []),
      ...(report.existingRecords || [])
    ];

    for (const candidate of candidates) {
      const key = candidate.playerName.toLowerCase().trim();
      const old = existingMap.get(key);

      const fields = candidate.stats || {};
      const values = Object.entries(fields);

      if (
        fields.matches === 0 &&
        values
          .filter(([field]) => field !== "matches")
          .every(([, value]) => value === 0)
      ) {
        suspiciousZeroRecords.push(candidate.playerName);
      }

      if (!old) continue;

      for (const [field, incoming] of values) {
        const current = old[field];

        if (current === null || current === undefined) {
          missing++;
          missingFields.push({
            player: candidate.playerName,
            field,
            incoming
          });
        } else if (Number(current) === Number(incoming)) {
          same++;
        } else {
          different++;
          conflicts.push({
            player: candidate.playerName,
            field,
            existing: current,
            incoming
          });
        }
      }
    }

    console.log("\n========== FIELD REVIEW ==========");
    console.log("Candidates:", candidates.length);
    console.log("Existing values already equal:", same);
    console.log("Existing values different:", different);
    console.log("Fields missing in existing records:", missing);

    console.log("\n========== DIFFERENT VALUES (FIRST 40) ==========");
    console.table(conflicts.slice(0, 40));

    console.log("\n========== MISSING FIELDS (FIRST 40) ==========");
    console.table(missingFields.slice(0, 40));

    console.log("\n========== SUSPICIOUS ALL-ZERO RECORDS ==========");
    console.log(suspiciousZeroRecords);

    console.log("\nREVIEW COMPLETE — NO DATABASE CHANGES MADE.");

  } catch (error) {
    console.error("REVIEW FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState) {
      await mongoose.disconnect();
    }
  }
}

run();
