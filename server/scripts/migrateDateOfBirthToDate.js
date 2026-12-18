const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
const mongoose = require("mongoose");
const { parseDateOfBirth } = require("../services/dateOfBirth");
const auction2026 = require("../data/auctions/2026-mini/data/auctionPlayers.json");

const catalogBySerial = new Map(
  (auction2026.players || []).map((p) => [Number(p.serialNumber), p])
);

function resolveMigrationDate(rawValue, docMeta = {}) {
  if (rawValue instanceof Date) return { status: "already-date", date: rawValue };
  if (rawValue === undefined || rawValue === null || rawValue === "") {
    return { status: "empty", date: null };
  }

  // Provenance check: if doc belongs to 2026-mini or matches catalog serialNumber with exact raw string, DMY is verified.
  const catalogPlayer = docMeta.catalogId != null ? catalogBySerial.get(Number(docMeta.catalogId)) : null;
  const isVerified2026 =
    docMeta.edition === "2026-mini" ||
    (catalogPlayer && String(catalogPlayer.dateOfBirth || "").trim() === String(rawValue).trim());

  const parsed = parseDateOfBirth(rawValue, {
    sourceFormat: isVerified2026 ? "DMY" : "auto"
  });

  if (!parsed) {
    return { status: "skipped-ambiguous-or-invalid", date: null };
  }
  return { status: "convert", date: parsed };
}

async function runDryRunOrApply(mode, { dbOverride = null, backupDirOverride = null } = {}) {
  const db = dbOverride || mongoose.connection.db;
  const backupRecords = [];
  const skippedRecords = [];
  const stats = { scanned: 0, alreadyDate: 0, convertCandidates: 0, updated: 0, skipped: 0 };

  // 1. Scan unsoldplayers.catalogSnapshot.dateOfBirth
  const unsoldCol = db.collection("unsoldplayers");
  const unsoldDocs = await unsoldCol
    .find({ "catalogSnapshot.dateOfBirth": { $exists: true, $ne: null } })
    .toArray();

  for (const doc of unsoldDocs) {
    stats.scanned += 1;
    const raw = doc.catalogSnapshot?.dateOfBirth;
    const res = resolveMigrationDate(raw, {
      edition: doc.edition || doc.catalogSnapshot?.edition,
      catalogId: doc.catalogId ?? doc.catalogSnapshot?.serialNumber
    });
    if (res.status === "already-date") {
      stats.alreadyDate += 1;
      continue;
    }
    if (res.status !== "convert") {
      stats.skipped += 1;
      skippedRecords.push({ collection: "unsoldplayers", _id: String(doc._id), roomId: doc.roomId, fieldPath: "catalogSnapshot.dateOfBirth", raw });
      continue;
    }
    stats.convertCandidates += 1;
    backupRecords.push({
      collection: "unsoldplayers",
      _id: String(doc._id),
      roomId: doc.roomId,
      name: doc.name,
      fieldPath: "catalogSnapshot.dateOfBirth",
      originalValue: raw,
      newIso: res.date.toISOString()
    });
  }

  // 2. Scan teams.squad[].dateOfBirth for any non-Date strings
  const teamsCol = db.collection("teams");
  const teamDocs = await teamsCol.find({ "squad.dateOfBirth": { $type: "string" } }).toArray();
  for (const doc of teamDocs) {
    for (let idx = 0; idx < (doc.squad || []).length; idx += 1) {
      const player = doc.squad[idx];
      if (!player || player.dateOfBirth === undefined || player.dateOfBirth === null || player.dateOfBirth instanceof Date) continue;
      stats.scanned += 1;
      const res = resolveMigrationDate(player.dateOfBirth, { edition: doc.edition });
      if (res.status !== "convert") {
        stats.skipped += 1;
        skippedRecords.push({ collection: "teams", _id: String(doc._id), roomId: doc.roomId, fieldPath: `squad.${idx}.dateOfBirth`, raw: player.dateOfBirth });
        continue;
      }
      stats.convertCandidates += 1;
      backupRecords.push({
        collection: "teams",
        _id: String(doc._id),
        roomId: doc.roomId,
        name: player.playerName || player.name,
        fieldPath: `squad.${idx}.dateOfBirth`,
        originalValue: player.dateOfBirth,
        newIso: res.date.toISOString()
      });
    }
  }

  // 3. Scan players / releasedplayers / auctionstates (rtmState.player.dateOfBirth) for safety
  for (const [colName, fieldPath] of [
    ["players", "dateOfBirth"],
    ["releasedplayers", "dateOfBirth"],
    ["auctionstates", "rtmState.player.dateOfBirth"]
  ]) {
    const col = db.collection(colName);
    const docs = await col.find({ [fieldPath]: { $type: "string" } }).toArray();
    for (const doc of docs) {
      stats.scanned += 1;
      const parts = fieldPath.split(".");
      let raw = doc;
      for (const p of parts) raw = raw?.[p];
      const res = resolveMigrationDate(raw, { edition: doc.edition || doc.rtmState?.player?.edition, catalogId: doc.catalogId ?? doc.rtmState?.player?.catalogId });
      if (res.status !== "convert") {
        stats.skipped += 1;
        skippedRecords.push({ collection: colName, _id: String(doc._id), roomId: doc.roomId, fieldPath, raw });
        continue;
      }
      stats.convertCandidates += 1;
      backupRecords.push({
        collection: colName,
        _id: String(doc._id),
        roomId: doc.roomId,
        name: doc.name || doc.rtmState?.player?.name || "",
        fieldPath,
        originalValue: raw,
        newIso: res.date.toISOString()
      });
    }
  }

  if (mode === "dry-run") {
    console.log(JSON.stringify({ mode, stats, sampleUpdates: backupRecords.slice(0, 10), skippedRecords }, null, 2));
    return { mode, stats, sampleUpdates: backupRecords.slice(0, 10), backupRecords, skippedRecords };
  }

  // Write reversible backup manifest BEFORE mutating any MongoDB record
  const backupDir = backupDirOverride || path.join(__dirname, "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(backupDir, `dob-migration-${stamp}.json`);
  fs.writeFileSync(backupPath, JSON.stringify({ createdAt: new Date().toISOString(), count: backupRecords.length, records: backupRecords }, null, 2), "utf8");

  for (const rec of backupRecords) {
    const col = db.collection(rec.collection);
    const _id = mongoose.Types.ObjectId.isValid(rec._id) ? new mongoose.Types.ObjectId(rec._id) : rec._id;
    const res = await col.updateOne(
      { _id, [rec.fieldPath]: rec.originalValue },
      { $set: { [rec.fieldPath]: new Date(rec.newIso) } }
    );
    if (res.modifiedCount > 0) stats.updated += 1;
  }

  console.log(JSON.stringify({ mode, backupPath, stats, skippedRecords }, null, 2));
  return { mode, backupPath, stats, skippedRecords };
}

async function runRollback(backupFilePath, { dbOverride = null } = {}) {
  const resolved = path.resolve(backupFilePath);
  const manifest = JSON.parse(fs.readFileSync(resolved, "utf8"));
  const db = dbOverride || mongoose.connection.db;
  let restored = 0;
  let skippedModifiedOrMissing = 0;
  for (const rec of manifest.records || []) {
    const expectedMigratedDate = new Date(rec.newIso);
    if (!rec?._id || !rec?.collection || !rec?.fieldPath || Number.isNaN(expectedMigratedDate.getTime())) {
      skippedModifiedOrMissing += 1;
      continue;
    }
    const col = db.collection(rec.collection);
    const _id = mongoose.Types.ObjectId.isValid(rec._id) ? new mongoose.Types.ObjectId(rec._id) : rec._id;
    // Compare-and-set: restore originalValue ONLY if the field still matches the exact Date written by this migration.
    const res = await col.updateOne(
      { _id, [rec.fieldPath]: expectedMigratedDate },
      { $set: { [rec.fieldPath]: rec.originalValue } }
    );
    if (res.modifiedCount > 0) restored += 1;
    else skippedModifiedOrMissing += 1;
  }
  const summary = {
    mode: "rollback",
    backupFilePath: resolved,
    totalInManifest: manifest.records?.length || 0,
    restored,
    skippedModifiedOrMissing
  };
  console.log(JSON.stringify(summary, null, 2));
  return summary;
}

if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2);
    const isApply = args.includes("--apply");
    const rollbackIdx = args.indexOf("--rollback");
    const rollbackFile = rollbackIdx >= 0 ? args[rollbackIdx + 1] : null;

    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 20000 });
    try {
      if (rollbackFile) {
        await runRollback(rollbackFile);
      } else {
        await runDryRunOrApply(isApply ? "apply" : "dry-run");
      }
    } finally {
      await mongoose.disconnect();
    }
  })();
}

module.exports = { resolveMigrationDate, runDryRunOrApply, runRollback };
