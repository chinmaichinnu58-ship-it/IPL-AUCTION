import { useEffect, useRef, useState } from 'react';
import useRoomSocket from '../hooks/useRoomSocket';
import PlayerPortrait from './PlayerPortrait';
import './SeasonCaptainAnnouncement.css';

const teamNames = { CSK: 'Chennai Super Kings', MI: 'Mumbai Indians', RCB: 'Royal Challengers Bengaluru', KKR: 'Kolkata Knight Riders', SRH: 'Sunrisers Hyderabad', DC: 'Delhi Capitals', PBKS: 'Punjab Kings', GT: 'Gujarat Titans', LSG: 'Lucknow Super Giants', RR: 'Rajasthan Royals' };

export default function SeasonCaptainAnnouncement({ roomCode, userTeam, isHost }) {
  const socket = useRoomSocket(roomCode, userTeam, isHost);
  const [announcement, setAnnouncement] = useState(null);
  const timeout = useRef(null);
  const shownEvent = useRef('');
  useEffect(() => {
    const show = event => {
      if (String(event?.roomId || '').toUpperCase() !== String(roomCode || '').toUpperCase() || !event?.captain?.playerName) return;
      const eventKey = `${event.roomId}|${event.teamName}|${event.captain.seasonKey}|${event.captain.confirmedAt || ''}|${event.captain.playerName}`;
      if (shownEvent.current === eventKey) return;
      shownEvent.current = eventKey;
      setAnnouncement(event);
      window.clearTimeout(timeout.current);
      timeout.current = window.setTimeout(() => setAnnouncement(null), 7000);
    };
    socket.on('seasonCaptainConfirmed', show);
    return () => { socket.off('seasonCaptainConfirmed', show); window.clearTimeout(timeout.current); };
  }, [roomCode, socket]);
  if (!announcement) return null;
  const { captain, teamName } = announcement;
  return <div className="season-captain-overlay" role="dialog" aria-modal="true" aria-label="Season captain announcement" onClick={() => setAnnouncement(null)}>
    <section className="season-captain-card" onClick={event => event.stopPropagation()}>
      <img className="season-captain-logo" src={`/logos/${String(teamName).toLowerCase()}.png`} alt="" onError={event => { event.currentTarget.hidden = true; }} />
      <span className="season-captain-kicker">CAPTAIN FOR THE UPCOMING SEASON</span>
      <PlayerPortrait name={captain.playerName} player={captain} className="season-captain-photo" loading="eager" />
      <h2>{captain.playerName}</h2><strong>CAPTAIN</strong><p>{teamNames[teamName] || teamName}</p>
      <button type="button" onClick={() => setAnnouncement(null)}>Dismiss</button>
    </section>
  </div>;
}
