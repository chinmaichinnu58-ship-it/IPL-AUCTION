require("dotenv").config();

const mongoose = require("mongoose");
const Player = require("../models/Player");

async function auditPhotos() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    const players = await Player.find().lean();

    const available = players.filter(
      p => p.photoUrl && p.photoUrl.trim() !== ""
    );

    const missing = players.filter(
      p => !p.photoUrl || p.photoUrl.trim() === ""
    );

    console.log("\n====== PLAYER PHOTO AUDIT ======");
    console.log("Total player records:", players.length);
    console.log("Photos available:", available.length);
    console.log("Photos missing:", missing.length);
    console.log("================================");

    console.log("\nFirst 20 players missing photos:");
    missing.slice(0, 20).forEach(p => console.log("-", p.name));

  } catch (error) {
    console.error(error);
  } finally {
    await mongoose.disconnect();
  }
}

auditPhotos();