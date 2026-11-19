import { useEffect, useRef, useState } from 'react';
import useRoomSocket from '../hooks/useRoomSocket';
import PlayerPortrait from './PlayerPortrait';
import './SeasonCaptainAnnouncement.css';

const teamNames = { CSK: 'Chennai Super Kings', MI: 'Mumbai Indians', RCB: 'Royal Challengers Bengaluru', KKR: 'Kolkata Knight Riders', SRH: 'Sunrisers Hyderabad', DC: 'Delhi Capitals', PBKS: 'Punjab Kings', GT: 'Gujarat Titans', LSG: 'Lucknow Super Giants', RR: 'Rajasthan Royals' };
const teamColours = { CSK: '#f5c542', MI: '#1e78d3', RCB: '#ef3340', KKR: '#7d56c2', SRH: '#f47a20', DC: '#2877d4', PBKS: '#d71920', GT: '#3aa7df', LSG: '#39c6db', RR: '#e8458b' };

// Purely decorative dust motes (positions/sizes only - no data).
const particles = [
  { left: '18%', top: '20%', size: 8, delay: '0s' },
  { left: '28%', top: '35%', size: 6, delay: '1.5s' },
  { left: '15%', top: '58%', size: 10, delay: '3s' },
  { left: '78%', top: '25%', size: 4, delay: '0.8s' },
  { left: '84%', top: '44%', size: 12, delay: '2.2s' },
  { left: '72%', top: '68%', size: 6, delay: '4s' },
  { left: '30%', top: '76%', size: 8, delay: '2.8s' },
  { left: '52%', top: '14%', size: 5, delay: '3.6s' },
  { left: '64%', top: '82%', size: 7, delay: '1.1s' }
];

// "Rohit Sharma" -> small first line + large surname. Single-word names use the large line only.
const splitName = fullName => {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { first: '', last: parts[0] || '' };
  return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] };
};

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
  const franchiseName = teamNames[teamName] || teamName;
  const { first, last } = splitName(captain.playerName);
  const longName = last.length > 9;
  return <div className="season-captain-overlay" style={{ '--captain-team': colour }} role="dialog" aria-modal="true" aria-label="Season captain announcement" onClick={() => setAnnouncement(null)}>
    <div className="season-captain-atmosphere" aria-hidden="true">
      <i className="season-captain-grid" />
      <i className="season-captain-flood season-captain-flood--left" />
      <i className="season-captain-flood season-captain-flood--right" />
      <i className="season-captain-beam season-captain-beam--left" />
      <i className="season-captain-beam season-captain-beam--right" />
      <i className="season-captain-core" />
      {particles.map((particle, index) => <i key={index} className="season-captain-particle" style={{ left: particle.left, top: particle.top, width: particle.size, height: particle.size, animationDelay: particle.delay }} />)}
    </div>

    <section className="season-captain-card" onClick={event => event.stopPropagation()}>
      <header className="season-captain-header">
        <div className="season-captain-season"><i aria-hidden="true" /><span>{captain.seasonKey || 'UPCOMING SEASON'}</span></div>
        <div className="season-captain-franchise">
          <div className="season-captain-crest"><img className="season-captain-logo" src={`/logos/${String(teamName).toLowerCase()}.png`} alt={`${franchiseName} logo`} onError={event => { event.currentTarget.parentElement.hidden = true; }} /></div>
          <strong className="season-captain-franchise-name">{franchiseName}</strong>
        </div>
        <h2 className="season-captain-heading">Introducing Your Season Captain</h2>
        <div className="season-captain-rule"><i /><span>A NEW ERA BEGINS</span><i /></div>
      </header>

      <div className="season-captain-stage">
        <div className="season-captain-portrait-wrap">
          <i className="season-captain-halo" aria-hidden="true" />
          <div className="season-captain-frame">
            <div className="season-captain-frame-inner">
              <PlayerPortrait name={captain.playerName} player={captain} className="season-captain-photo" loading="eager" />
              <i className="season-captain-vignette" aria-hidden="true" />
            </div>
          </div>
          <span className="season-captain-crown" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false"><path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z" fill="currentColor" /></svg>
          </span>
        </div>

        <div className="season-captain-info">
          <div className="season-captain-badge">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2l2.4 7.4h7.6l-6.2 4.5 2.4 7.4-6.2-4.5-6.2 4.5 2.4-7.4-6.2-4.5h7.6z" fill="currentColor" /></svg>
            OFFICIAL TEAM CAPTAIN
          </div>
          <div className="season-captain-name">
            {first && <span className="season-captain-first">{first}</span>}
            <h3 className={`season-captain-last${longName ? ' is-long' : ''}`}>{last}</h3>
          </div>
          <p className="season-captain-tagline">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" fill="currentColor" /></svg>
            <span>LEADING THE TEAM INTO THE NEW SEASON</span>
          </p>
        </div>
      </div>

      <footer className="season-captain-footer">
        <span className="season-captain-footer-team"><i aria-hidden="true" />{franchiseName}</span>
        <button type="button" className="season-captain-dismiss" onClick={() => setAnnouncement(null)}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
          Dismiss
        </button>
      </footer>
    </section>
  </div>;
}
