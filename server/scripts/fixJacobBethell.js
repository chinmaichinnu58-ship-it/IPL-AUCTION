
require("dotenv").config();
require("dns").setServers(["1.1.1.1", "8.8.8.8"]);

const mongoose = require("mongoose");
const Player = require("../models/Player");

async function fixJacobBethell() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    const id = "6a2e481b3b397a9f186f33fd";

    const player = await Player.findById(id);

    if (!player) {
      console.log("Jacob Bethell record not found.");
      return;
    }

    player.name = "Jacob Bethell";
    player.country = "England";
    player.role = "ALL-ROUNDER";
    player.dateOfBirth = new Date("2003-10-23");

    await player.save();

    console.log("JACOB BETHELL UPDATED SUCCESSFULLY");
    console.log(player.toObject());

  } catch (error) {
    console.error("ERROR:", error.message);
  } finally {
    await mongoose.disconnect();
  }
}

fixJacobBethell();
