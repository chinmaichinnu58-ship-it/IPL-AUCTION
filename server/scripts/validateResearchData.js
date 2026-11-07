
const fs = require("fs");

const file = "./server/data/career-stats/342_players_research_enriched.json";

const data = JSON.parse(fs.readFileSync(file, "utf8"));

const players = data.players;

const verified = players.filter(
  p => p.researchStatus === "VERIFIED_STATS_FOUND"
);

const pending = players.filter(
  p => p.researchStatus === "NOT_YET_VERIFIED"
);

const missingSources = verified.filter(
  p => !p.verifiedCareerData?.source_url
);

console.log("========== RESEARCH VALIDATION ==========");
console.log("Total records:", players.length);
console.log("Unique names:", new Set(players.map(p => p.auctionName)).size);
console.log("Verified entries:", verified.length);
console.log("Pending entries:", pending.length);
console.log("Verified entries without source URL:", missingSources.length);

console.log("\nRESEARCH STATUS:");
console.log("VALIDATION COMPLETE");
