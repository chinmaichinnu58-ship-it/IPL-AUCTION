const fs = require("fs");

const filePath = "./server/data/career-stats/auction_574_combined_career_stats.json";

const data = JSON.parse(fs.readFileSync(filePath, "utf8"));

const player = data.players.find((p) =>
  p.name.toLowerCase().includes("william") &&
  p.name.toLowerCase().includes("rourke")
);

if (!player) {
  console.log("William O'Rourke not found");
  process.exit(1);
}

console.log("Old name:", JSON.stringify(player.name));

player.name = "William O'Rourke";

fs.writeFileSync(filePath, JSON.stringify(data, null, 2));

console.log("New name:", player.name);
console.log("SUCCESS");
