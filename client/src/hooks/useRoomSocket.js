import { useEffect } from 'react';
import socket from '../services/socket';

export default function useRoomSocket(roomCode, teamName, isHost = false) {
  useEffect(() => {
    if (!roomCode || !teamName) return undefined;
    const join = () => socket.emit('joinRoom', {
      roomId: roomCode,
      teamName,
      isHost,
      managerName: sessionStorage.getItem('ipl_manager_name') || localStorage.getItem('ipl_manager_name') || '',
      sessionToken: sessionStorage.getItem('ipl_session_token') || ''
    });
    join();
    socket.on('connect', join);
    return () => socket.off('connect', join);
  }, [roomCode, teamName, isHost]);
  return socket;
}
