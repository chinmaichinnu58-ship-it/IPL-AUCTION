import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Crown, LoaderCircle, LockKeyhole, Radio, Users } from 'lucide-react';
import api from '../services/api';
import HomeButton from '../components/navigation/HomeButton';
import { ErrorState, GlassCard, LoadingState, PageBackground, PrimaryButton, StatusBadge } from '../components/ui';
import './LobbyEntryPage.css';

export default function LobbyEntryPage({ roomCode, onJoined, onGoHome }) {
  const topNav = <nav className="lobby-entry-topnav" aria-label="Primary"><HomeButton onHome={onGoHome} /></nav>;
  const [lobby, setLobby] = useState(null);
  const [teamCode, setTeamCode] = useState('');
  const [managerName, setManagerName] = useState(() => localStorage.getItem('ipl_manager_name') || '');
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    api.get(`/lobby/${encodeURIComponent(roomCode)}`)
      .then(({ data }) => {
        if (!live) return;
        setLobby(data);
        setTeamCode(data.teams?.find(team => team.available)?.code || '');
        if (data.membership?.teamCode) {
          try { sessionStorage.setItem('ipl_room_welcome', `Welcome back! Your ${data.membership.teamCode} franchise is ready.`); } catch { /* Session storage is optional. */ }
          onJoined({ ...data.membership, roomCode, restored: true, sessionToken: sessionStorage.getItem('ipl_session_token') });
        }
      })
      .catch((requestError) => setError(requestError.response?.data?.message || 'This invitation is unavailable.'))
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [roomCode, onJoined]);

  const availableCount = useMemo(() => lobby?.teams?.filter(team => team.available).length || 0, [lobby]);
  const selectedTeam = lobby?.teams?.find(team => team.code === teamCode);

  const joinRoom = async (event) => {
    event.preventDefault();
    if (!managerName.trim() || !teamCode) return setError('Enter your manager name and select an available franchise.');
    setJoining(true);
    setError('');
    try {
      const { data } = await api.post('/claim-team', { roomId: roomCode, teamName: teamCode, managerName: managerName.trim() });
      sessionStorage.setItem('ipl_room_code', roomCode);
      sessionStorage.setItem('ipl_user_team', teamCode);
      sessionStorage.setItem('ipl_session_token', data.sessionToken || '');
      sessionStorage.setItem('ipl_manager_name', managerName.trim());
      sessionStorage.setItem('ipl_is_host', 'false');
      localStorage.setItem('ipl_manager_name', managerName.trim());
      onJoined({ roomCode, teamCode, managerName: managerName.trim(), ...data });
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not claim this franchise. Refresh the lobby and try an available team.');
      setJoining(false);
    }
  };

  if (loading) {
    return (
      <PageBackground>
        <main className="lobby-entry">
          {topNav}
          <GlassCard className="lobby-entry-card">
            <LoadingState title={`Connecting to room ${roomCode}…`} description="Verifying room status and open franchises." />
          </GlassCard>
        </main>
      </PageBackground>
    );
  }

  if (!lobby) {
    return (
      <PageBackground>
        <main className="lobby-entry">
          {topNav}
          <GlassCard className="lobby-entry-card">
            <ErrorState
              title="Invitation unavailable"
              description={error || 'This room could not be found.'}
              action={<a className="ca-btn ca-btn--primary" href="/">Return to simulator</a>}
            />
          </GlassCard>
        </main>
      </PageBackground>
    );
  }

  if (lobby.room?.status === 'COMPLETED') {
    return (
      <PageBackground>
        <main className="lobby-entry">
          {topNav}
          <GlassCard className="lobby-entry-card">
            <div style={{ display: 'grid', placeItems: 'center', gap: 12, textAlign: 'center', padding: '20px 0' }}>
              <LockKeyhole size={28} />
              <h1 className="ca-pixel-title" style={{ margin: 0 }}>Auction completed</h1>
              <p style={{ margin: 0, color: 'var(--ca-text-secondary)' }}>This room has finished and is no longer accepting new franchise managers.</p>
              <a className="ca-btn ca-btn--primary" href="/">Return to simulator</a>
            </div>
          </GlassCard>
        </main>
      </PageBackground>
    );
  }

  return (
    <PageBackground>
      <main className="lobby-entry">
        {topNav}
        <GlassCard className="lobby-entry-card">
          <div className="entry-eyebrow">
            <span className="entry-brand-mark">CA</span>
            <span>CRICKAUCTION</span>
            <span>/</span>
            <StatusBadge variant="live" dot><Radio size={12} /> LIVE ROOM ACCESS</StatusBadge>
          </div>
          <div className="entry-title-row">
            <div>
              <span className="entry-kicker">INVITATION / {lobby.room.roomId}</span>
              <h1>{lobby.room.roomName || 'IPL Auction Lobby'}</h1>
              <p>Hosted by <strong>{lobby.room.host || 'Auction host'}</strong> · {lobby.room.auctionType?.toUpperCase()} format</p>
            </div>
            <div className="entry-host-mark"><Crown size={20} /></div>
          </div>
          <div className="entry-room-summary">
            <span><Users size={16} /> {lobby.room.participantCount ?? (10 - availableCount)}/{lobby.room.participantCapacity || 10} people joined</span>
            <span>Choose an available franchise to join</span>
          </div>
          <form onSubmit={joinRoom}>
            <label className="entry-label">
              MANAGER NAME
              <input value={managerName} maxLength={32} onChange={event => setManagerName(event.target.value)} placeholder="Enter your name" autoComplete="name" />
            </label>
            <fieldset className="entry-team-grid">
              <legend>SELECT AN AVAILABLE FRANCHISE</legend>
              {lobby.teams.map(team => (
                <button
                  type="button"
                  key={team.code}
                  disabled={!team.available}
                  onClick={() => setTeamCode(team.code)}
                  className={`entry-team ${teamCode === team.code ? 'is-selected' : ''} ${!team.available ? 'is-taken' : ''}`}
                >
                  <img src={team.logo} alt="" />
                  <span><strong>{team.code}</strong><small>{team.name}</small></span>
                  <i>{team.available ? (teamCode === team.code ? 'SELECTED' : 'AVAILABLE') : (team.managerName || 'TAKEN')}</i>
                </button>
              ))}
            </fieldset>
            {selectedTeam && <p className="entry-selected-confirm" role="status">Selected: <strong>{selectedTeam.name} ({selectedTeam.code})</strong></p>}
            {availableCount === 0 && <p className="entry-error" role="status">All franchises are occupied. Ask the host to open a slot or share another room code.</p>}
            <p className="entry-recovery">Returning from another device? Use the original browser where you joined. If its storage was cleared, ask the host to release the franchise before joining again.</p>
            {error && <p className="entry-error" role="alert">{error}</p>}
            <PrimaryButton className="entry-join" type="submit" disabled={joining || !teamCode || availableCount === 0}>
              {joining ? <LoaderCircle className="spin" size={18} /> : <ArrowRight size={18} />}
              {joining ? 'CONNECTING' : 'JOIN AUCTION ROOM'}
            </PrimaryButton>
          </form>
        </GlassCard>
      </main>
    </PageBackground>
  );
}
