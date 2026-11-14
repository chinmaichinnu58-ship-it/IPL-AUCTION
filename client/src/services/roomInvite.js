export function getRoomInviteUrl(roomCode, origin = window.location.origin) {
  return `${origin}/lobby/${encodeURIComponent(roomCode || "")}`;
}

export function getInviteDestination(room) {
  if (['IN_PROGRESS', 'EXIT_PROCESSING', 'COMPLETED'].includes(room?.status)) return 'auction';
  return room?.retentionMode === 'CUSTOM_2024' ? 'retention' : 'lobby';
}
