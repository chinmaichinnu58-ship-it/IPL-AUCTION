require("dotenv").config();
const mongoose = require("mongoose");
const Player = require("../models/Player");

async function run() {
  await mongoose.connect(process.env.MONGO_URI);

  const players = await Player.find({
    name: { $in: ["Akash Singh", "Himanshu Singh"] }
  }).select("name country auctionNumber setName setNumber").lean();

  console.table(players);

  await mongoose.disconnect();
}

run().catch(console.error);