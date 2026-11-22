const mongoose = require("mongoose");
const dns = require("dns");

dns.setServers(["8.8.8.8", "8.8.4.4"]);

const Player = require("../models/Player");

const MONGO_URI = process.env.MONGO_URI;
if (!MONGO_URI) {
  throw new Error("MONGO_URI is required. Set it in your local environment before running this import script.");
}

const players = [
  {
    name: "Jos Buttler",
    country: "England",
    role: "Wicketkeeper",
    basePrice: 20000000,
    setName: "M1",
    cappedStatus: "Capped"
  },
  {
    name: "Shreyas Iyer",
    country: "India",
    role: "Batter",
    basePrice: 20000000,
    setName: "M1",
    cappedStatus: "Capped"
  },
  {
    name: "Ravindra Jadeja",
    country: "India",
    role: "All Rounder",
    basePrice: 15000000,
    setName: "AL1",
    cappedStatus: "Capped"
  }
];

async function importPlayers() {
  try {
    await mongoose.connect(MONGO_URI);

    console.log("MongoDB Connected");

    await Player.deleteMany({});

    await Player.insertMany(players);

    console.log("Players Imported Successfully");

    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}

importPlayers();