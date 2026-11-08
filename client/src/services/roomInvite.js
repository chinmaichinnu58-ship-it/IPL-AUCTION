export function getRoomInviteUrl(roomCode, origin = window.location.origin) {
  return `${origin}/lobby/${encodeURIComponent(roomCode || "")}`;
}

export function getInviteDestination(room) {
  return room?.retentionMode === 'CUSTOM_2024' ? 'retention' : 'lobby';
}
