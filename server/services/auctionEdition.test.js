import { describe, expect, it } from 'vitest';
import auctionEdition from './auctionEdition.js';

const {
  EDITIONS,
  resolveEdition,
  get2026AuctionPlayers,
  get2026RetainedByTeam,
  salaryCroresToRupees
} = auctionEdition;

describe("auction edition isolation", () => {
  it("keeps legacy rooms on their original edition behavior", () => {
    expect(resolveEdition({ auctionType: "mega" })).toBe(EDITIONS.IPL_2025_MEGA);
    expect(resolveEdition({ auctionType: "mini" })).toBe("legacy-mini");
  });

  it("uses the supplied 2026 catalog in official order and INR lakhs", () => {
    const players = get2026AuctionPlayers();
    expect(players).toHaveLength(350);
    expect(players.map(player => player.serialNumber)).toEqual(Array.from({ length: 350 }, (_, index) => index + 1));
    expect(players[0]).toMatchObject({
      name: "Devon Conway",
      setName: "BA1",
      setNumber: 1,
      auctionNumber: 1,
      basePrice: 200
    });
    expect(players.find(player => player.serialNumber === 205)?.name).toBe("Kuldip Yadav");
  });

  it("keeps franchise retained lists separate and converts crore salaries to rupees", () => {
    const teams = get2026RetainedByTeam();
    expect(Object.values(teams).flat()).toHaveLength(163);
    expect(teams.RCB.some(player => player.name === "Virat Kohli")).toBe(true);
    expect(salaryCroresToRupees(2.6)).toBe(26_000_000);
  });
});
