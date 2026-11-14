import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyRoomSession, getRoomSession, saveRoomSession } from './roomSession';

describe('persistent room sessions', () => {
  beforeEach(() => {
    const storage = () => {
      const values = new Map();
      return { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key), clear: () => values.clear() };
    };
    globalThis.localStorage = storage();
    globalThis.sessionStorage = storage();
  });
  afterEach(() => { localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks(); });

  it('restores a room token after session storage has been cleared', () => {
    const saved = saveRoomSession({ roomCode: 'abc123', teamCode: 'mi', managerName: 'Manager', sessionToken: 'secure-token' });
    expect(getRoomSession('ABC123')).toEqual(saved);
    applyRoomSession(saved);
    expect(sessionStorage.getItem('ipl_user_team')).toBe('MI');
    expect(sessionStorage.getItem('ipl_session_token')).toBe('secure-token');
  });

  it('does not return a session for another room', () => {
    saveRoomSession({ roomCode: 'ABC123', teamCode: 'MI', sessionToken: 'secure-token' });
    expect(getRoomSession('OTHER1')).toBeNull();
  });
});
