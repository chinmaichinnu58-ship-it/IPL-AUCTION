import { describe, expect, it } from "vitest";
import profileModule from "./playerProfile.js";

const { officialProfile } = profileModule.default || profileModule;

describe("edition-specific official player profiles", () => {
  it("uses the supplied 2025 source for Shepherd and Bethell", () => {
    const shepherd = officialProfile({ name: "Romario Shepherd" }, "2025-mega");
    const bethell = officialProfile({ name: "Jacob Bethell" }, "2025-mega");
    expect(shepherd).toMatchObject({ country: "West Indies", countryCode: "WI", isOverseas: true, primaryRole: "ALL-ROUNDER", bowlingStyle: "RIGHT ARM Fast" });
    expect(bethell).toMatchObject({ country: "England", countryCode: "ENG", isOverseas: true, primaryRole: "ALL-ROUNDER", battingStyle: "LHB" });
  });

  it("keeps edition catalogs separate and returns no guessed classification", () => {
    expect(officialProfile({ name: "not in catalog" }, "2025-mega")).toBeNull();
    expect(officialProfile({ name: "not in catalog" }, "2026-mini")).toBeNull();
    expect(officialProfile({ name: "Devon Conway" }, "2026-mini")).toMatchObject({ country: "New Zealand", isOverseas: true, classificationSource: "2026 official auction catalog" });
  });
});
