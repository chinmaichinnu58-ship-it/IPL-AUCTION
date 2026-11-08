const mongoose = require("mongoose");
require("dotenv").config();

async function run() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    const db = mongoose.connection.db;
    const collections = await db.listCollections().toArray();

    console.log("Collections:", collections.map(c => c.name).join(", "));

    const playersCollection = collections.find(c =>
      /players/i.test(c.name)
    );

    if (!playersCollection) {
      console.log("Player collection not found.");
      return;
    }

    const collection = db.collection(playersCollection.name);
    const total = await collection.countDocuments();

    const missing = await collection.find({
      $or: [
        { basePrice: { $exists: false } },
        { basePrice: null },
        { basePrice: "" },
        { basePrice: 0 },
        { basePrice: { $type: "string", $regex: /^\s*$/ } }
      ]
    }).toArray();

    console.log("\nTOTAL PLAYERS:", total);
    console.log("PLAYERS WITH MISSING BASE PRICE:", missing.length);

    missing.forEach((p, i) => {
      console.log(`\n${i + 1}. ${p.name || p.playerName || "Unknown"}`);
      console.log("ID:", p._id);
      console.log("Base Price:", p.basePrice);
      console.log("Role:", p.role);
      console.log("Set:", p.set || p.auctionSet);
    });

    console.log("\nAUDIT COMPLETE — NO DATABASE CHANGES MADE.");
  } catch (err) {
    console.error(err.message);
  } finally {
    await mongoose.disconnect();
  }
}

run();
