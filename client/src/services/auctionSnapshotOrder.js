export function shouldApplyAuctionSnapshot(current, roomId, snapshot) {
  return Boolean(snapshot && snapshot.roomId === roomId && Number.isFinite(snapshot.revision)
    && (current.roomId !== roomId || snapshot.revision > current.revision));
}
