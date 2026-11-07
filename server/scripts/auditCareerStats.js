
const fs = require("fs");
const path = require("path");

const filePath = path.join(
  __dirname,
  "../data/career-stats/auction_574_combined_career_stats.json"
);

const data = JSON.parse(fs.readFileSync(filePath, "utf8"));

const statuses = {};

for (const p of data.players) {
  const status = p.statsStatus || "MISSING_STATUS";
  statuses[status] = (statuses[status] || 0) + 1;
}

console.log("TOTAL PLAYERS:", data.players.length);
console.log("\nSTATUS COUNTS:");
console.log(statuses);

console.log("\nFIRST 10 RECORDS WITHOUT STATISTICS:");

let shown = 0;

for (const p of data.players) {
  const hasStats = [
    p.runs,
    p.wickets,
    p.matches,
    p.catches
  ].some(v => v !== null && v !== undefined);

  if (!hasStats && shown < 10) {
    console.log({
      name: p.name,
      status: p.statsStatus,
      source: p.statsSource
    });
    shown++;
  }
}
