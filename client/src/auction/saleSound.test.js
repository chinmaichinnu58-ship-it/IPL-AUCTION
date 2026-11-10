import { describe, expect, it } from "vitest";
import { getConfirmedSaleInfo, getSaleEventKey, getTeamAnthemSource, markSaleEventSeen, TEAM_ANTHEM_SOURCES } from "./saleSound.js";

describe("sale sound mapping", () => {
  it("maps every franchise to its existing public sound file", () => {
    expect(TEAM_ANTHEM_SOURCES).toEqual({
      CSK: "/sounds/csk-sold.mp3",
      MI: "/sounds/mi-sold.mp3",
      RCB: "/sounds/rcb-sold.mp3",
      KKR: "/sounds/kkr-sold.mp3",
      SRH: "/sounds/srh-sold.mp3",
      DC: "/sounds/dc-sold.mp3",
      PBKS: "/sounds/pbks-sold.mp3",
      GT: "/sounds/gt-sold.mp3",
      LSG: "/sounds/lsg-sold.mp3",
      RR: "/sounds/rr-sold.mp3"
    });
    for (const source of Object.values(TEAM_ANTHEM_SOURCES)) expect(source).toMatch(/^\/sounds\/[a-z]+-sold\.mp3$/);
  });

  it("normalizes canonical franchise identifiers and rejects unknown teams", () => {
    expect(getTeamAnthemSource(" rCb ")).toBe("/sounds/rcb-sold.mp3");
    expect(getTeamAnthemSource("unknown")).toBeNull();
  });

  it("uses stable sale identity to deduplicate repeated notifications", () => {
    const sale = { saleId: "sale-123", player: "Player A", team: "RCB", amount: 50000000 };
    const firstNotification = getSaleEventKey("room-1", sale);
    const repeatedNotification = getSaleEventKey("ROOM-1", sale);
    const seen = new Set();
    expect(firstNotification).toBe("ROOM-1|sale-123");
    expect(repeatedNotification).toBe(firstNotification);
    expect(markSaleEventSeen(seen, firstNotification)).toBe(true);
    expect(markSaleEventSeen(seen, repeatedNotification)).toBe(false);
  });

  it("accepts only backend-confirmed sale notifications, never unsold or client claims", () => {
    const saleInfo = { player: "Player A", team: "RCB", amount: 50000000 };
    expect(getConfirmedSaleInfo({ saleConfirmed: true, soldInfo: saleInfo })).toBe(saleInfo);
    expect(getConfirmedSaleInfo({ unsoldInfo: { player: "Player B" } })).toBeNull();
    expect(getConfirmedSaleInfo({ soldInfo: saleInfo })).toBeNull();
  });
});
