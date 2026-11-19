import { useEffect, useRef, useState } from 'react';
import useRoomSocket from '../hooks/useRoomSocket';
import PlayerPortrait from './PlayerPortrait';
import './SeasonCaptainAnnouncement.css';

const teamNames = { CSK: 'Chennai Super Kings', MI: 'Mumbai Indians', RCB: 'Royal Challengers Bengaluru', KKR: 'Kolkata Knight Riders', SRH: 'Sunrisers Hyderabad', DC: 'Delhi Capitals', PBKS: 'Punjab Kings', GT: 'Gujarat Titans', LSG: 'Lucknow Super Giants', RR: 'Rajasthan Royals' };
const teamColours = { CSK: '#f5c542', MI: '#1e78d3', RCB: '#ef3340', KKR: '#7d56c2', SRH: '#f47a20', DC: '#2877d4', PBKS: '#d71920', GT: '#3aa7df', LSG: '#39c6db', RR: '#e8458b' };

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
  const colour = teamColours[teamName] || '#b9f66a';
  return <div className="season-captain-overlay" style={{ '--captain-team': colour }} role="dialog" aria-modal="true" aria-label="Season captain announcement" onClick={() => setAnnouncement(null)}>
    <section className="season-captain-card" onClick={event => event.stopPropagation()}>
      <i className="season-captain-light season-captain-light--left" /><i className="season-captain-light season-captain-light--right" /><i className="season-captain-particles" />
      <header><img className="season-captain-logo" src={`/logos/${String(teamName).toLowerCase()}.png`} alt={`${teamNames[teamName] || teamName} logo`} onError={event => { event.currentTarget.hidden = true; }} /><div><span>OFFICIAL SEASON CAPTAIN</span><small>{captain.seasonKey || 'UPCOMING SEASON'}</small></div></header>
      <div className="season-captain-portrait-wrap"><PlayerPortrait name={captain.playerName} player={captain} className="season-captain-photo" loading="eager" /><b aria-hidden="true">♛</b></div>
      <h2>{captain.playerName}</h2><strong>CAPTAIN</strong><p>{teamNames[teamName] || teamName}</p>
      <button type="button" onClick={() => setAnnouncement(null)}>Dismiss</button>
    </section>
  </div>;
}
