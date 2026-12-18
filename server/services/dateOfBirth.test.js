import { describe, expect, it } from "vitest";
import dobModule from "./dateOfBirth.js";
import editionModule from "./auctionEdition.js";

const { parseDateOfBirth } = dobModule.default || dobModule;
const { get2026AuctionPlayers } = editionModule.default || editionModule;

describe("dateOfBirth normalization", () => {
  it("parses unambiguous DD/MM/YYYY catalog dates into UTC Date instances", () => {
    const dt = parseDateOfBirth("21/10/2000", { sourceFormat: "DMY" });
    expect(dt).toBeInstanceOf(Date);
    expect(dt.toISOString()).toBe("2000-10-21T00:00:00.000Z");
  });

  it("preserves single-digit month/day in explicit DMY mode", () => {
    const dt = parseDateOfBirth("08/7/1991", { sourceFormat: "DMY" });
    expect(dt).toBeInstanceOf(Date);
    expect(dt.toISOString()).toBe("1991-07-08T00:00:00.000Z");
  });

  it("refuses to guess ambiguous slash strings without explicit sourceFormat", () => {
    expect(parseDateOfBirth("08/07/1991")).toBeNull();
    expect(parseDateOfBirth("08/07/1991", { sourceFormat: "auto" })).toBeNull();
    // Unambiguous because day > 12:
    const clear = parseDateOfBirth("21/10/2000", { sourceFormat: "auto" });
    expect(clear?.toISOString()).toBe("2000-10-21T00:00:00.000Z");
  });

  it("rejects invalid calendar dates cleanly", () => {
    expect(parseDateOfBirth("31/02/2000", { sourceFormat: "DMY" })).toBeNull();
    expect(parseDateOfBirth("99/99/2000", { sourceFormat: "DMY" })).toBeNull();
  });

  it("hydrates all 350 2026-mini catalog players with valid Date objects", () => {
    const players = get2026AuctionPlayers();
    expect(players).toHaveLength(350);
    for (const player of players) {
      expect(player.dateOfBirth).toBeInstanceOf(Date);
      expect(Number.isNaN(player.dateOfBirth.getTime())).toBe(false);
    }
  });
});
