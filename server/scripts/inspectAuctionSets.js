const fs = require("fs");

const file = "server/data/career-stats/ipl_2025_auction_sets_574.json";

const data = JSON.parse(fs.readFileSync(file, "utf8"));

const players = Array.isArray(data) ? data : data.players;

if (!Array.isArray(players)) {
  throw new Error("Player array not found in JSON");
}

const sets = [...new Set(players.map(p => p.setName))];

console.log("====== AUCTION SET AUDIT ======");
console.log("Total records:", players.length);
console.log("Unique player names:", new Set(players.map(p => p.name)).size);
console.log("Total sets:", sets.length);
console.log("Set names:", sets.join(", "));

console.log("\nFirst 5 players:");
console.log(players.slice(0, 5));

console.log("\nAUDIT COMPLETE");