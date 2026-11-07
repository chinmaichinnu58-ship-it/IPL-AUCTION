
const fs = require("fs");

const file = "./server/data/career-stats/auction_574_combined_career_stats.json";
const data = JSON.parse(fs.readFileSync(file, "utf8"));

const matched = data.players.filter(p =>
  ["CAREER_DATASET_MATCH", "YEARLY_DATASET_MATCH"].includes(p.statsStatus)
);

const allZero = matched.filter(p => {
  const fields = [
    p.runs, p.wickets, p.matches, p.catches,
    p.fours, p.sixes, p.highestScore
  ];

  return fields.every(v => v == null || v === 0);
});

console.log("ZERO-STAT RECORDS:", allZero.length);

allZero.forEach(p => {
  console.log({
    name: p.name,
    source: p.statsSource,
    seasons: p.seasons,
    statsThroughYear: p.statsThroughYear,
    runs: p.runs,
    wickets: p.wickets,
    matches: p.matches,
    battingInnings: p.battingInnings,
    ballsFaced: p.ballsFaced,
    ballsBowled: p.ballsBowled
  });
});
