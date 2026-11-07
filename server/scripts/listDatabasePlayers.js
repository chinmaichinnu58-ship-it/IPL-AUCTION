
require("dotenv").config();

const mongoose = require("mongoose");
const Player = require("../models/Player");

async function listPlayers() {
  try {
    require("node:dns").setServers(["1.1.1.1", "8.8.8.8"]);

    await mongoose.connect(process.env.MONGO_URI);

    const players = await Player.find({}, "name country role")
      .sort({ name: 1 });

    console.log("\nTOTAL DATABASE PLAYERS:", players.length);
    console.table(players.map((p) => ({
      name: p.name,
      country: p.country,
      role: p.role
    })));

  } catch (error) {
    console.error(error.message);
  } finally {
    await mongoose.disconnect();
  }
}

listPlayers();
