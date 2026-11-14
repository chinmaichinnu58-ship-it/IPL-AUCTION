import { useEffect } from 'react';
import socket from '../services/socket';
import { applyRoomSession, getRoomSession } from '../services/roomSession';

export default function useRoomSocket(roomCode, teamName, isHost = false) {
  useEffect(() => {
    if (!roomCode || !teamName) return undefined;
    const persisted = getRoomSession(roomCode);
    if (persisted) applyRoomSession(persisted);
    const join = () => socket.emit('joinRoom', {
      roomId: roomCode,
      teamName: persisted?.teamCode || teamName,
      isHost: Boolean(persisted?.isHost) || isHost,
      managerName: persisted?.managerName || sessionStorage.getItem('ipl_manager_name') || localStorage.getItem('ipl_manager_name') || '',
      sessionToken: persisted?.sessionToken || sessionStorage.getItem('ipl_session_token') || ''
    });
    join();
    socket.on('connect', join);
    return () => socket.off('connect', join);
  }, [roomCode, teamName, isHost]);
  return socket;
}
