
const mongoose = require("mongoose");
const XLSX = require("xlsx");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const Player = require("../models/Player");

const EXCEL_PATH = path.join(
  __dirname,
  "../data/auctions/2025-mega/ipl_2025_auction_master.xlsx"
);

function parseExcelDate(value) {
  if (value instanceof Date && !isNaN(value)) {
    // Read the calendar date as Excel displays it.
    return new Date(Date.UTC(
      value.getFullYear(),
      value.getMonth(),
      value.getDate()
    ));
  }

  if (typeof value === "number") {
    const p = XLSX.SSF.parse_date_code(value);
    if (!p) return null;

    return new Date(Date.UTC(p.y, p.m - 1, p.d));
  }

  if (typeof value === "string" && value.trim()) {
    const m = value.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);

    if (m) {
      return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    }
  }

  return null;
}

function dateKey(value) {
  if (!value) return null;

  const d = new Date(value);
  if (isNaN(d)) return null;

  return [
    d.getUTCFullYear(),
    String(d.getUTCMonth() + 1).padStart(2, "0"),
    String(d.getUTCDate()).padStart(2, "0")
  ].join("-");
}

async function main() {
  const apply = process.argv.includes("--apply");

  if (!fs.existsSync(EXCEL_PATH)) {
    throw new Error("Master Excel file not found.");
  }

  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI missing from .env.");
  }

  // Read Excel dates as Date objects.
  const workbook = XLSX.readFile(EXCEL_PATH, {
    cellDates: true
  });

  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: null });

  const excelMap = new Map();

  for (const row of rows) {
    const number = Number(row["List Sr.No."]);
    if (!Number.isInteger(number)) continue;

    if (excelMap.has(number)) {
      throw new Error(`Duplicate Excel auction number: ${number}`);
    }

    const dob = parseExcelDate(row["DOB"]);
    const role = String(row["Specialism"] || "")
      .trim()
      .toLowerCase();

    if (!dob || !role) {
      throw new Error(`Missing DOB or role at auction number ${number}`);
    }

    excelMap.set(number, { dob, role });
  }

  if (excelMap.size !== 574) {
    throw new Error(`Expected 574 Excel players, found ${excelMap.size}`);
  }

  await mongoose.connect(process.env.MONGO_URI);

  const players = await Player.find({}).lean();

  if (players.length !== 574) {
    throw new Error(`Expected 574 MongoDB players, found ${players.length}`);
  }

  const dbMap = new Map();

  for (const player of players) {
    const number = Number(player.auctionNumber);

    if (!Number.isInteger(number) || dbMap.has(number)) {
      throw new Error(`Invalid or duplicate MongoDB auction number: ${number}`);
    }

    dbMap.set(number, player);
  }

  if (dbMap.size !== excelMap.size) {
    throw new Error("Excel and MongoDB auction number counts differ.");
  }

  const operations = [];
  const differences = [];

  for (const [number, source] of excelMap) {
    const player = dbMap.get(number);

    if (!player) {
      throw new Error(`Missing MongoDB player at auction number ${number}`);
    }

    const updates = {};

    const oldDob = dateKey(player.dateOfBirth);
    const newDob = dateKey(source.dob);

    if (oldDob !== newDob) {
      updates.dateOfBirth = source.dob;

      differences.push({
        auctionNumber: number,
        player: player.name,
        field: "dateOfBirth",
        old: oldDob,
        new: newDob
      });
    }

    const oldRole = String(player.role || "").trim().toLowerCase();

    if (oldRole !== source.role) {
      updates.role = source.role;

      differences.push({
        auctionNumber: number,
        player: player.name,
        field: "role",
        old: oldRole,
        new: source.role
      });
    }

    if (Object.keys(updates).length) {
      operations.push({
        updateOne: {
          filter: {
            _id: player._id,
            auctionNumber: number
          },
          update: { $set: updates }
        }
      });
    }
  }

  console.log("\n===== DOB & ROLE SYNC =====");
  console.log("Excel players:", excelMap.size);
  console.log("MongoDB players:", players.length);
  console.log("Records needing updates:", operations.length);
  console.log("Total field changes:", differences.length);

  console.log("\nImportant date checks:");

  for (const number of [1, 2, 306, 574]) {
    const source = excelMap.get(number);
    const player = dbMap.get(number);

    console.log({
      auctionNumber: number,
      player: player.name,
      excelDOB: dateKey(source.dob),
      databaseDOB: dateKey(player.dateOfBirth)
    });
  }

  console.log("\nChanges preview:");
  console.table(differences.slice(0, 20));

  if (!apply) {
    console.log("\nPREVIEW ONLY — NO DATABASE CHANGES MADE.");
    return;
  }

  // Backup all existing player documents before writing.
  const backupDir = path.join(__dirname, "../backups");
  fs.mkdirSync(backupDir, { recursive: true });

  const backupPath = path.join(
    backupDir,
    `players-before-dob-role-sync-${Date.now()}.json`
  );

  fs.writeFileSync(
    backupPath,
    JSON.stringify(players, null, 2)
  );

  console.log("\nBackup created:", backupPath);

  if (operations.length) {
    const result = await Player.bulkWrite(operations, {
      ordered: true
    });

    console.log("Matched documents:", result.matchedCount);
    console.log("Modified documents:", result.modifiedCount);
  }

  // Verify the saved data against Excel.
  const updatedPlayers = await Player.find({}).lean();
  const updatedMap = new Map(
    updatedPlayers.map(p => [Number(p.auctionNumber), p])
  );

  let remaining = 0;

  for (const [number, source] of excelMap) {
    const player = updatedMap.get(number);

    if (
      !player ||
      dateKey(player.dateOfBirth) !== dateKey(source.dob) ||
      String(player.role || "").trim().toLowerCase() !== source.role
    ) {
      remaining++;
    }
  }

  console.log("\n===== FINAL VERIFICATION =====");
  console.log("Player count:", updatedPlayers.length);
  console.log("Remaining differences:", remaining);
  console.log(remaining === 0 ? "SYNC VERIFIED SUCCESSFULLY." : "VERIFICATION FAILED — CHECK REQUIRED.");
}

main()
  .catch(error => {
    console.error("\nSYNC STOPPED:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState) {
      await mongoose.disconnect();
    }
  });
