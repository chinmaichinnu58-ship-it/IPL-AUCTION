const SESSION_PREFIX = 'ipl_room_session_';

function keyFor(roomCode) {
  return `${SESSION_PREFIX}${String(roomCode || '').trim().toUpperCase()}`;
}

export function getRoomSession(roomCode) {
  try {
    const raw = localStorage.getItem(keyFor(roomCode));
    const session = raw ? JSON.parse(raw) : null;
    if (!session?.roomCode || !session?.teamCode || !session?.sessionToken) return null;
    return session.roomCode === String(roomCode || '').trim().toUpperCase() ? session : null;
  } catch {
    return null;
  }
}

export function saveRoomSession(session) {
  const roomCode = String(session?.roomCode || '').trim().toUpperCase();
  if (!roomCode || !session?.teamCode || !session?.sessionToken) return null;
  const stored = {
    roomCode,
    teamCode: String(session.teamCode).trim().toUpperCase(),
    managerName: String(session.managerName || '').trim(),
    sessionToken: String(session.sessionToken),
    isHost: Boolean(session.isHost || session.userType === 'HOST')
  };
  try { localStorage.setItem(keyFor(roomCode), JSON.stringify(stored)); } catch { /* Browser storage can be disabled. */ }
  return stored;
}

export function applyRoomSession(session) {
  if (!session) return;
  try {
    sessionStorage.setItem('ipl_room_code', session.roomCode);
    sessionStorage.setItem('ipl_user_team', session.teamCode);
    sessionStorage.setItem('ipl_manager_name', session.managerName || '');
    sessionStorage.setItem('ipl_session_token', session.sessionToken);
    sessionStorage.setItem('ipl_is_host', String(Boolean(session.isHost)));
  } catch { /* Browser storage can be disabled. */ }
}

export function sessionForRequest(config) {
  const roomCode = String(
    config?.data?.roomId || config?.data?.roomCode ||
    config?.url?.match(/\/(?:lobby|current|counts|pool|players|mode|retention|completion)\/([^/?]+)/)?.[1] || ''
  ).trim().toUpperCase();
  return roomCode ? getRoomSession(roomCode) : null;
}
