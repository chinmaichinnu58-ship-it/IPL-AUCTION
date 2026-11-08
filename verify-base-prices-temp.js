require("dotenv").config();
const mongoose = require("mongoose");

async function verify() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    const Player = require("./server/models/Player");

    const total = await Player.countDocuments();

    const missing = await Player.countDocuments({
      $or: [
        { basePrice: { $exists: false } },
        { basePrice: null },
        { basePrice: "" },
        { basePrice: 0 }
      ]
    });

    console.log("\n========== BASE PRICE VERIFICATION ==========");
    console.log("Total players:", total);
    console.log("Missing base prices:", missing);
    console.log("Players with base prices:", total - missing);
    console.log("=============================================");
    console.log(missing === 0 && total === 574
      ? "SUCCESS: ALL 574 PLAYERS HAVE BASE PRICES!"
      : "WARNING: PLEASE CHECK THE DATABASE");

  } catch (error) {
    console.error(error);
  } finally {
    await mongoose.disconnect();
  }
}

verify();
