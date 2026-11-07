
require("dotenv").config();

const mongoose = require("mongoose");
const XLSX = require("xlsx");
const path = require("path");
const Player = require("./models/Player");

async function importPlayers() {
  try {
    console.log("Connecting to MongoDB...");

    // Use the working DNS workaround for this process.
    require("node:dns").setServers(["1.1.1.1", "8.8.8.8"]);

    await mongoose.connect(process.env.MONGO_URI);
    console.log("Connected to database:", mongoose.connection.name);

    const filePath = path.join(__dirname, "../client/players.xlsx");
    const workbook = XLSX.readFile(filePath);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet);

    console.log("Excel rows found:", rows.length);

    const operations = [];
    let skipped = 0;

    for (const row of rows) {
      let firstName = String(row["First Name"] || "")
        .trim()
        .replace(/\s+/g, " ");

      let surname = String(row["Surname"] || "")
        .trim()
        .replace(/\s+/g, " ");

      let country = String(row["Country"] || "").trim();

      // Repair the known malformed Excel row.
      if (
        Number(row["List Sr.No."]) === 306 &&
        !country &&
        /Jacob\s+Bethell\s+England/i.test(firstName)
      ) {
        firstName = "Jacob";
        surname = "Bethell";
        country = "England";
      }

      const name = `${firstName} ${surname}`.trim();

      if (!name || !country) {
        skipped++;
        console.log("Skipped incomplete row:", row["List Sr.No."], name);
        continue;
      }

      const price =
        row["Reserve Price Rs\nLakh"] ??
        row["Reserve Price Rs Lakh"] ??
        0;

      const player = {
        name,
        country,
        role: String(row["Specialism"] || "").trim(),
        basePrice: Number(price) * 100000,
        setName: String(row["2025 Set"] || "").trim(),
        setNumber: Number(row["Set No."] || 0),
        auctionNumber: Number(row["Auction No."] || 0),
        cappedStatus: String(row["C/U/A"] || "Capped").trim()
      };

      operations.push({
        updateOne: {
          filter: { name: player.name, country: player.country },
          update: { $set: player },
          upsert: true
        }
      });
    }

    if (operations.length > 0) {
      const result = await Player.bulkWrite(operations, {
        ordered: false
      });

      console.log("New players inserted:", result.upsertedCount);
      console.log("Existing players updated:", result.modifiedCount);
    }

    console.log("Rows skipped:", skipped);
    console.log("Total players in MongoDB:", await Player.countDocuments());
  } catch (error) {
    console.error("Import failed:", error.message);
  } finally {
    await mongoose.disconnect();
  }
}

importPlayers();
