
require("dotenv").config({
  path: require("path").join(__dirname, "../../.env")
});

const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");
const PlayerStats = require("../models/PlayerStats");

async function backupPlayerStats() {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI is missing from .env");
    }

    await mongoose.connect(process.env.MONGO_URI);

    const records = await PlayerStats.find({}).lean();

    const backupDir = path.join(__dirname, "../backups");
    fs.mkdirSync(backupDir, { recursive: true });

    const filename = `playerstats-backup-${Date.now()}.json`;
    const backupPath = path.join(backupDir, filename);

    fs.writeFileSync(
      backupPath,
      JSON.stringify(records, null, 2),
      "utf8"
    );

    console.log("BACKUP SUCCESSFUL");
    console.log("Records backed up:", records.length);
    console.log("Backup file:", backupPath);
    console.log("No database records were modified.");
  } catch (error) {
    console.error("BACKUP FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

backupPlayerStats();
