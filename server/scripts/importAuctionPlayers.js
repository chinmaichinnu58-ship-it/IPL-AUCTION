
const mongoose = require("mongoose");
const xlsx = require("xlsx");
const path = require("path");

require("dotenv").config({
  path: path.join(__dirname, "../../.env")
});

const Player = require("../models/Player");

const FILE_PATH = path.join(
  __dirname,
  "../data/auctions/2025-mega/ipl_2025_auction_master.xlsx"
);

const countries = [
  "India", "England", "Australia", "South Africa",
  "New Zealand", "West Indies", "Sri Lanka",
  "Bangladesh", "Afghanistan", "Pakistan",
  "Zimbabwe", "Ireland", "Netherlands",
  "Scotland", "United States", "United Arab Emirates",
  "Namibia", "Nepal", "Canada", "Oman"
];

const normalize = value =>
  String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");

function excelDateToISO(value) {
  if (!value) return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // Use the Excel date's local calendar components, not UTC conversion.
    return [
      value.getFullYear(),
      String(value.getMonth() + 1).padStart(2, "0"),
      String(value.getDate()).padStart(2, "0")
    ].join("-");
  }

  return null;
}

function databaseDateToISO(value) {
  if (!value) return null;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0")
  ].join("-");
}

async function runAudit() {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI missing from .env");
    }

    const workbook = xlsx.readFile(FILE_PATH, {
      cellDates: true
    });

    const sheet = workbook.Sheets[workbook.SheetNames[0]];

    const rows = xlsx.utils.sheet_to_json(sheet, {
      defval: null
    });

    if (rows.length !== 574) {
      throw new Error(`Expected 574 records, found ${rows.length}`);
    }

    const excelPlayers = rows.map((row, index) => {
      let first = String(row["First Name"] || "")
        .replace(/\s+/g, " ")
        .trim();

      const surname = String(row["Surname"] || "").trim();
      let country = String(row["Country"] || "").trim();

      if (!country) {
        const found = countries.find(c =>
          first.toLowerCase().endsWith(c.toLowerCase())
        );

        if (found) {
          country = found;
          first = first.slice(0, -found.length).trim();
        }
      }

      const name = [first, surname]
        .filter(Boolean)
        .join(" ")
        .trim();

      const auctionNumber = Number(row["List Sr.No."]);
      const price = Number(row["Reserve Price Rs\nLakh"]);

      if (
        !name ||
        !country ||
        !Number.isFinite(auctionNumber) ||
        !Number.isFinite(price)
      ) {
        throw new Error(`Invalid Excel record at row ${index + 2}`);
      }

      return {
        name,
        country,
        role: row["Specialism"],
        basePrice: price * 100000,
        dateOfBirth: excelDateToISO(row["DOB"]),
        setName: row["2025 Set"],
        setNumber: Number(row["Set No."]),
        auctionNumber,
        cappedStatus: row["C/U/A"]
      };
    });

    const numbers = excelPlayers.map(p => p.auctionNumber);

    if (new Set(numbers).size !== 574) {
      throw new Error("Duplicate auction numbers in Excel.");
    }

    await mongoose.connect(process.env.MONGO_URI);

    const dbPlayers = await Player.find().lean();

    const dbByAuctionNumber = new Map();

    for (const player of dbPlayers) {
      const number = Number(player.auctionNumber);

      if (dbByAuctionNumber.has(number)) {
        throw new Error(`Duplicate database auction number: ${number}`);
      }

      dbByAuctionNumber.set(number, player);
    }

    const differences = [];
    let matched = 0;

    for (const excel of excelPlayers) {
      const db = dbByAuctionNumber.get(excel.auctionNumber);

      if (!db) {
        differences.push({
          auctionNumber: excel.auctionNumber,
          player: excel.name,
          field: "MISSING PLAYER",
          excel: excel.name,
          database: "Not found"
        });
        continue;
      }

      matched++;

      const checks = {
        name: [normalize(excel.name), normalize(db.name)],
        country: [normalize(excel.country), normalize(db.country)],
        role: [normalize(excel.role), normalize(db.role)],
        basePrice: [excel.basePrice, Number(db.basePrice)],
        setName: [normalize(excel.setName), normalize(db.setName)],
        setNumber: [excel.setNumber, Number(db.setNumber)],
        cappedStatus: [
          normalize(excel.cappedStatus),
          normalize(db.cappedStatus)
        ],
        dateOfBirth: [
          excel.dateOfBirth,
          databaseDateToISO(db.dateOfBirth)
        ]
      };

      for (const [field, [expected, actual]] of Object.entries(checks)) {
        if (expected !== actual) {
          differences.push({
            auctionNumber: excel.auctionNumber,
            player: excel.name,
            field,
            excel: expected,
            database: actual
          });
        }
      }
    }

    console.log("\n====== FINAL AUCTION AUDIT ======");
    console.log("Excel records:", excelPlayers.length);
    console.log("MongoDB records:", dbPlayers.length);
    console.log("Matched by auction number:", matched);
    console.log("Field differences:", differences.length);

    console.log("\nDIFFERENCES:");
    console.table(differences);

    console.log("\nAUDIT ONLY — NO DATABASE CHANGES MADE.");

  } catch (error) {
    console.error("\nAUDIT FAILED:", error.message);
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

runAudit();
