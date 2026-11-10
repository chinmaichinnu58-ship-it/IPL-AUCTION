export const TEAM_ANTHEM_SOURCES = Object.freeze({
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

export function getTeamAnthemSource(team) {
  return TEAM_ANTHEM_SOURCES[String(team || "").trim().toUpperCase()] || null;
}

export function getSaleEventKey(roomId, saleInfo = {}) {
  const saleIdentity = saleInfo.saleId || saleInfo.playerId || [
    String(saleInfo.player || "").trim().toLowerCase(),
    String(saleInfo.team || "").trim().toUpperCase(),
    Number(saleInfo.amount) || 0
  ].join("|");
  return `${String(roomId || "").trim().toUpperCase()}|${saleIdentity}`;
}

export function markSaleEventSeen(seenEvents, eventKey) {
  if (seenEvents.has(eventKey)) return false;
  seenEvents.add(eventKey);
  return true;
}

export function getConfirmedSaleInfo(payload) {
  return payload?.saleConfirmed === true && payload.soldInfo ? payload.soldInfo : null;
}
