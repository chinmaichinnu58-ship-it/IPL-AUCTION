
const fs = require("fs");

const filePath = "./server/data/career-stats/auction_574_combined_career_stats.json";

const data = JSON.parse(fs.readFileSync(filePath, "utf8"));

const needsResearch = data.players.filter(p => {
  if (p.statsStatus === "NO_MATCH_FOUND") {
    return true;
  }

  if (
    p.statsStatus === "CAREER_DATASET_MATCH" ||
    p.statsStatus === "YEARLY_DATASET_MATCH"
  ) {
    const fields = [
      p.runs,
      p.wickets,
      p.matches,
      p.catches,
      p.fours,
      p.sixes,
      p.highestScore
    ];

    return fields.every(v => v == null || v === 0);
  }

  return false;
});

const columns = [
  "name",
  "country",
  "role",
  "statsStatus",
  "statsSource",
  "runs",
  "wickets",
  "matches",
  "statsThroughYear"
];

function escapeCSV(value) {
  const text = value == null ? "" : String(value);
  return '"' + text.replace(/"/g, '""') + '"';
}

const csv = [
  columns.join(","),
  ...needsResearch.map(p =>
    columns.map(c => escapeCSV(p[c])).join(",")
  )
].join("\n");

const output = "./server/data/career-stats/players-needing-stats.csv";

fs.writeFileSync(output, csv, "utf8");

console.log("TOTAL PLAYERS TO RESEARCH:", needsResearch.length);
console.log("FILE CREATED:", output);
console.log("Original 574 player records unchanged.");
