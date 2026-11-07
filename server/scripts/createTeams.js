const mongoose = require("mongoose");
const dns = require("dns");
require("dotenv").config();

const Team = require("../models/Team");

dns.setServers(["8.8.8.8", "8.8.4.4"]);

const teams = [
  { teamName: "RCB", purse: 1250000000 },
  { teamName: "MI", purse: 1250000000 },
  { teamName: "CSK", purse: 1250000000 },
  { teamName: "KKR", purse: 1250000000 },
  { teamName: "SRH", purse: 1250000000 },
  { teamName: "GT", purse: 1250000000 },
  { teamName: "LSG", purse: 1250000000 },
  { teamName: "PBKS", purse: 1250000000 },
  { teamName: "DC", purse: 1250000000 },
  { teamName: "RR", purse: 1250000000 }
];

async function createTeams() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    await Team.deleteMany({});

    await Team.insertMany(teams);

    console.log("IPL Teams Created Successfully");

    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}

createTeams();