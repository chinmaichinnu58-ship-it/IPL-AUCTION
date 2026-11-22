import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { getPreviousFranchise } = require("./RTMEngine.js");

describe("RTM previous-franchise identity matching", () => {
  it("does not give the SRH RTM entitlement to the same-name bowler", () => {
    expect(getPreviousFranchise({ name: "Akash Singh", role: "BOWLER" })).toBeNull();
  });

  it("resolves the same-name wicketkeeper to the 2024 SRH squad", () => {
    expect(getPreviousFranchise({ name: "Akash Singh", role: "WICKETKEEPER" })?.previousFranchise).toBe("SRH");
  });

});
