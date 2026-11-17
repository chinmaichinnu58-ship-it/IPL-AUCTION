const crypto = require("crypto");

const normalise = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
const aliasToCanonical = new Map([
  ["mohammed shami", "mohammad shami"],
  ["mohd shami", "mohammad shami"],
  ["n tilak varma", "tilak varma"],
  ["tilak verma", "tilak varma"],
  ["vyshak vijay kumar", "vyshak vijaykumar"],
  ["vijaykumar vyshak", "vyshak vijaykumar"],
  ["sai kishore", "r sai kishore"],
  ["joshua little", "josh little"],
  ["br sharath", "b r sharath"],
  ["k gowtham", "krishnappa gowtham"]
]);

function canonicalName(name) { return aliasToCanonical.get(normalise(name)) || normalise(name); }
function stableIdentityKey(record) {
  const seed = [canonicalName(record.name || record.playerName), normalise(record.country), record.dateOfBirth || record.dob || "", normalise(record.role)].join("|");
  return `gpt20-${crypto.createHash("sha256").update(seed).digest("hex").slice(0, 20)}`;
}

function compatible(left, right) {
  const leftDob = left.dateOfBirth || left.dob;
  const rightDob = right.dateOfBirth || right.dob;
  if (leftDob && rightDob && String(leftDob) !== String(rightDob)) return false;
  if (left.country && right.country && normalise(left.country) !== normalise(right.country)) return false;
  return true;
}

function resolveRecords(records = []) {
  const identities = [];
  const sourceLinks = [];
  const review = [];
  for (const record of records) {
    const name = record.name || record.playerName;
    const key = canonicalName(name);
    const candidates = identities.filter(identity => identity.normalisedName === key && compatible(record, identity));
    let identity;
    if (candidates.length === 1) identity = candidates[0];
    else if (candidates.length > 1) {
      review.push({ sourceRecordId: record.sourceRecordId, playerName: name, reason: "Multiple compatible canonical identities" });
      identity = { canonicalPlayerId: stableIdentityKey({ ...record, sourceRecordId: record.sourceRecordId }), canonicalName: name, normalisedName: key, country: record.country || null, role: record.role || null, dateOfBirth: record.dateOfBirth || null, aliases: [name], confidence: "LOW" };
      identities.push(identity);
    } else {
      identity = { canonicalPlayerId: stableIdentityKey(record), canonicalName: name, normalisedName: key, country: record.country || null, role: record.role || null, dateOfBirth: record.dateOfBirth || null, aliases: [name], confidence: aliasToCanonical.has(normalise(name)) ? "REVIEWED_ALIAS" : "SOURCE_MATCH" };
      identities.push(identity);
    }
    if (!identity.aliases.includes(name)) identity.aliases.push(name);
    sourceLinks.push({ sourceRecordId: record.sourceRecordId, sourceFilename: record.sourceFilename, sourceType: record.sourceType, canonicalPlayerId: identity.canonicalPlayerId, originalName: name, originalRole: record.role || null, originalCountry: record.country || null, franchise: record.franchise || null });
  }
  return { identities, sourceLinks, review };
}

module.exports = { normalise, canonicalName, stableIdentityKey, compatible, resolveRecords };
