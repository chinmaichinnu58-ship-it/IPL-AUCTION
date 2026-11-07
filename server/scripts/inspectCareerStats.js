const fs = require("fs");
const path = require("path");

const filePath = path.resolve(
  __dirname,
  "../data/career-stats/auction_574_combined_career_stats.json"
);

const data = JSON.parse(fs.readFileSync(filePath, "utf8"));

const records = Array.isArray(data) ? data : data.players;

console.log("\nTOTAL RECORDS:", records.length);

console.log("\nFIRST 5 COMPLETE RECORDS:");

records.slice(0, 5).forEach((record, index) => {
  console.log(`\nRECORD ${index + 1}`);
  console.log(JSON.stringify(record, null, 2));
});

console.log("\nAVAILABLE STATUS VALUES:");

const statuses = {};

records.forEach(record => {
  const status = String(record.status ?? "MISSING");
  statuses[status] = (statuses[status] || 0) + 1;
});

console.log(statuses);

console.log("\nAVAILABLE FIELD NAMES:");

console.log(Object.keys(records[0] || {}));