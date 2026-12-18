import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { resolveMigrationDate, runDryRunOrApply, runRollback } = require("./migrateDateOfBirthToDate");

function getPath(obj, dotPath) {
  return dotPath.split(".").reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
}

function setPath(obj, dotPath, value) {
  const parts = dotPath.split(".");
  let cursor = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (cursor[parts[i]] == null) cursor[parts[i]] = {};
    cursor = cursor[parts[i]];
  }
  cursor[parts[parts.length - 1]] = value;
}

function createFakeDb(seedCollections) {
  const store = new Map();
  for (const [name, docs] of Object.entries(seedCollections)) {
    store.set(name, docs.map((d) => structuredClone(d)));
  }

  let updateCalls = 0;

  return {
    getUpdateCalls: () => updateCalls,
    getDocs: (name) => store.get(name) || [],
    collection(name) {
      if (!store.has(name)) store.set(name, []);
      const docs = store.get(name);
      const matchesFilter = (doc, filter) =>
        Object.entries(filter).every(([key, expected]) => {
          const actual = key === "_id" ? String(doc._id) : getPath(doc, key);
          if (key !== "_id" && expected && typeof expected === "object" && !(expected instanceof Date) && !expected._bsontype) {
            if ("$exists" in expected && expected.$exists) return actual !== undefined;
            if ("$type" in expected && expected.$type === "string") return typeof actual === "string";
            return false;
          }
          if (expected instanceof Date) {
            return actual instanceof Date && actual.getTime() === expected.getTime();
          }
          return (key === "_id" ? String(actual) : actual) === (key === "_id" ? String(expected) : expected);
        });

      return {
        find(filter) {
          return {
            async toArray() {
              return docs.filter((d) => matchesFilter(d, filter)).map((d) => structuredClone(d));
            }
          };
        },
        async updateOne(filter, update) {
          updateCalls += 1;
          const target = docs.find((d) => matchesFilter(d, filter));
          if (!target) return { matchedCount: 0, modifiedCount: 0 };
          for (const [fieldPath, val] of Object.entries(update.$set || {})) {
            setPath(target, fieldPath, val);
          }
          return { matchedCount: 1, modifiedCount: 1 };
        }
      };
    }
  };
}

describe("migrateDateOfBirthToDate safety and idempotency", () => {
  const tempDirs = [];

  afterEach(() => {
    while (tempDirs.length) {
      fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
    }
  });

  it("refuses ambiguous non-2026 slash strings and invalid dates safely", () => {
    expect(resolveMigrationDate("08/07/1991", { edition: "2026-mini" }).status).toBe("convert");
    expect(resolveMigrationDate("08/07/1991", { edition: "2025-mega" }).status).toBe("skipped-ambiguous-or-invalid");
    expect(resolveMigrationDate("31/02/1999", { edition: "2026-mini" }).status).toBe("skipped-ambiguous-or-invalid");
    expect(resolveMigrationDate(new Date("1991-07-08T00:00:00.000Z")).status).toBe("already-date");
  });

  it("dry-run performs zero DB writes", async () => {
    const fakeDb = createFakeDb({
      unsoldplayers: [
        { _id: "650000000000000000000001", roomId: "R1", edition: "2026-mini", name: "Devon Conway", catalogSnapshot: { dateOfBirth: "08/07/1991" } }
      ]
    });

    const dry = await runDryRunOrApply("dry-run", { dbOverride: fakeDb });
    expect(dry.stats.convertCandidates).toBe(1);
    expect(fakeDb.getUpdateCalls()).toBe(0);
    expect(fakeDb.getDocs("unsoldplayers")[0].catalogSnapshot.dateOfBirth).toBe("08/07/1991");
  });

  it("is idempotent on apply and rollback skips documents modified after migration", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dob-mig-test-"));
    tempDirs.push(tempDir);

    const fakeDb = createFakeDb({
      unsoldplayers: [
        { _id: "650000000000000000000001", roomId: "R1", edition: "2026-mini", name: "Player One", catalogSnapshot: { dateOfBirth: "08/07/1991" } },
        { _id: "650000000000000000000002", roomId: "R1", edition: "2026-mini", name: "Player Two", catalogSnapshot: { dateOfBirth: "19/01/1998" } },
        { _id: "650000000000000000000003", roomId: "R1", edition: "2025-mega", name: "Ambiguous Doc", catalogSnapshot: { dateOfBirth: "04/05/1995" } }
      ]
    });

    const first = await runDryRunOrApply("apply", { dbOverride: fakeDb, backupDirOverride: tempDir });
    expect(first.stats).toMatchObject({ scanned: 3, convertCandidates: 2, updated: 2, skipped: 1 });
    expect(fs.existsSync(first.backupPath)).toBe(true);

    const second = await runDryRunOrApply("apply", { dbOverride: fakeDb, backupDirOverride: tempDir });
    expect(second.stats).toMatchObject({ alreadyDate: 2, convertCandidates: 0, updated: 0, skipped: 1 });

    // Simulate a subsequent legitimate edit to Player Two after migration
    fakeDb.getDocs("unsoldplayers")[1].catalogSnapshot.dateOfBirth = new Date("1998-01-20T00:00:00.000Z");

    const rb = await runRollback(first.backupPath, { dbOverride: fakeDb });
    expect(rb).toMatchObject({ totalInManifest: 2, restored: 1, skippedModifiedOrMissing: 1 });

    // Player One restored to original string; Player Two preserved with newer Date; Ambiguous untouched
    expect(fakeDb.getDocs("unsoldplayers")[0].catalogSnapshot.dateOfBirth).toBe("08/07/1991");
    expect(fakeDb.getDocs("unsoldplayers")[1].catalogSnapshot.dateOfBirth).toEqual(new Date("1998-01-20T00:00:00.000Z"));
    expect(fakeDb.getDocs("unsoldplayers")[2].catalogSnapshot.dateOfBirth).toBe("04/05/1995");
  });
});
