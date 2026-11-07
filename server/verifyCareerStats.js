require("dotenv").config();

const mongoose = require("mongoose");
const CareerStats = require("./models/CareerStats");

async function verify() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    const records = await CareerStats.find().lean();

    console.log("\n========== DATABASE VERIFICATION ==========");
    console.log("Total records:", records.length);

    console.log(
      "Cricsheet:",
      records.filter(x => x.statsSource === "CRICSHEET_MATCH_DATA").length
    );

    console.log(
      "360 CSV:",
      records.filter(x => x.statsSource === "USER_360_CSV").length
    );

    console.log(
      "Without source:",
      records.filter(x => !x.statsSource).length
    );

    console.log("\nSample records:");

    console.log(JSON.stringify(
      records.filter(x => x.statsSource).slice(0, 5).map(x => ({
        playerName: x.playerName,
        matches: x.matches,
        runs: x.runs,
        wickets: x.wickets,
        statsSource: x.statsSource,
        statsVerification: x.statsVerification
      })),
      null,
      2
    ));

    console.log("============================================");

  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

verify();
