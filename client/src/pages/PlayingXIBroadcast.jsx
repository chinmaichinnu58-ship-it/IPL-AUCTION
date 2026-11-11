import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, RefreshCw, ShieldCheck, Sparkles, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import PlayerPortrait from '../components/PlayerPortrait';
import './PlayingXIBroadcast.css';

const money = value => `₹${(Number(value || 0) / 1e7).toFixed(2)} Cr`;
const score = value => value == null || value === '' || !Number.isFinite(Number(value)) ? '—' : Number(value).toFixed(2);
const stat = value => value == null || value === '' ? 'N/A' : value;

export default function PlayingXIBroadcast({ roomCode, userTeam }) {
  const [teams, setTeams] = useState([]);
  const [rankings, setRankings] = useState([]);
  const [edition, setEdition] = useState('2025-mega');
  const [selectedTeam, setSelectedTeam] = useState(userTeam || '');
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);

  useEffect(() => {
    let live = true;
    let busy = false;
    const load = async () => {
      if (busy) return;
      busy = true;
      try {
        const { data } = await api.get(`/franchise-exits/${encodeURIComponent(roomCode)}/dashboard`);
        if (!live) return;
        setTeams(data.teams || []);
        setRankings(data.rankings || []);
        setEdition(data.edition || '2025-mega');
        setSelectedTeam(current => (data.teams || []).some(team => team.teamName === current) ? current : data.teams?.[0]?.teamName || '');
        setUpdatedAt(new Date());
        setError('');
      } catch (requestError) {
        if (live) setError(requestError.response?.data?.message || 'The franchise lineup is unavailable right now.');
      } finally { busy = false; }
    };
    load();
    const timer = setInterval(load, 6000);
    return () => { live = false; clearInterval(timer); };
  }, [roomCode]);

  const active = useMemo(() => teams.find(team => team.teamName === selectedTeam) || null, [teams, selectedTeam]);
  const squad = active?.squad || [];
  const aiXI = active?.aiRecommendation?.playingXI || [];
  const matchDayXI = active?.matchDayXI || [];
  const lockedXI = active?.locked && active?.finalXI?.playingXI?.length === 11
    ? active.finalXI.playingXI.map(item => squad.find(player => player.playerId === item.playerId) || item) : null;
  const recommendedXI = lockedXI || (matchDayXI.length === 11 ? matchDayXI : aiXI.length === 11 ? aiXI.map(item => squad.find(player => player.playerId === item.playerId) || item) : null);
  const presentation = recommendedXI || squad;
  const complete = Boolean(recommendedXI);
  const impact = active?.aiRecommendation?.impactPlayer;

  return <main className="xi-broadcast">
    <header className="xi-broadcast-top"><Link to={`/auction/${encodeURIComponent(roomCode)}`}><ArrowLeft size={16}/> LIVE AUCTION</Link><span>{roomCode} · {edition === '2026-mini' ? '2026 MINI AUCTION' : '2025 MEGA AUCTION'}</span></header>
    <section className="xi-broadcast-hero">
      <div className="xi-broadcast-glow"/>
      <div className="xi-broadcast-brand"><img src={`/logos/${String(active?.teamName || '').toLowerCase()}.png`} alt=""/><div><span>FRANCHISE LINEUP</span><h1>{active?.teamName || 'Playing XI'}</h1></div></div>
      <div className="xi-broadcast-heading"><span>IPL AUCTION SIMULATOR · {edition === '2026-mini' ? '2026 MINI' : '2025 MEGA'}</span><h2>{complete ? 'PLAYING XI' : 'SQUAD PRESENTATION'}</h2><p>{complete ? 'Validated saved selection from the room squad' : squad.length < 11 ? `${squad.length} PLAYERS AVAILABLE — PLAYING XI INCOMPLETE` : `${squad.length} PLAYERS AVAILABLE · VALIDATED XI NOT SAVED`}</p></div>
      <div className="xi-broadcast-select"><label htmlFor="xi-franchise">VIEW FRANCHISE</label><select id="xi-franchise" value={selectedTeam} onChange={event => setSelectedTeam(event.target.value)}>{teams.map(team => <option key={team.teamName} value={team.teamName}>{team.teamName}</option>)}</select></div>
    </section>
    {error && <p className="xi-broadcast-error" role="alert">{error}</p>}
    {active && <>
      <section className="xi-broadcast-scorebar">
        <div><small>SQUAD</small><strong>{active.squadSize}/25</strong></div>
        <div><small>PURSE</small><strong>{money(active.purse)}</strong></div>
        <div><small>RTM CARDS</small><strong>{active.rtmCardsRemaining ?? '—'}</strong></div>
        <div><small>{active.squadStrength == null ? 'SQUAD RATING' : 'FINAL SQUAD STRENGTH'}</small><strong>{active.squadStrength == null ? 'PROVISIONAL PENDING' : `${score(active.squadStrength)}/10`}</strong></div>
        <div><small>MATCH DAY XI</small><strong>{active.matchDayRating == null ? '—' : `${score(active.matchDayRating)}/10`}</strong></div>
      </section>
      <section className="xi-broadcast-pitch">
        <div className="xi-pitch-lines" aria-hidden="true"/>
        <div className="xi-broadcast-players">
          {presentation.map((player, index) => <article className="xi-broadcast-player" key={player.playerId || `${player.name}-${index}`} style={{ '--delay': `${index * 35}ms` }}>
            <PlayerPortrait name={player.name} player={player} className="xi-broadcast-photo" loading="eager"/>
            <span className="xi-broadcast-number">{String(index + 1).padStart(2, '0')}</span>
            <strong>{player.name}</strong>
            <small>{player.role || 'Role unavailable'}</small>
            <em>{player.country || 'Country unavailable'}{player.isWicketkeeper ? ' · WK' : ''}</em>
            <details className="xi-broadcast-stats"><summary>CAREER STATS</summary><div>
              <span>Matches <b>{stat(player.stats?.matches)}</b></span><span>Innings <b>{stat(player.stats?.innings)}</b></span><span>Runs <b>{stat(player.stats?.runs)}</b></span><span>Avg <b>{stat(player.stats?.average)}</b></span><span>SR <b>{stat(player.stats?.strikeRate)}</b></span><span>High <b>{stat(player.stats?.highestScore)}</b></span><span>50s / 100s <b>{stat(player.stats?.fifties)} / {stat(player.stats?.hundreds)}</b></span><span>4s / 6s <b>{stat(player.stats?.fours)} / {stat(player.stats?.sixes)}</b></span><span>Overs <b>{stat(player.stats?.overs)}</b></span><span>Wickets <b>{stat(player.stats?.wickets)}</b></span><span>Economy <b>{stat(player.stats?.economy)}</b></span><span>Bowling avg / SR <b>{stat(player.stats?.bowlingAverage)} / {stat(player.stats?.bowlingStrikeRate)}</b></span><span>Best <b>{stat(player.stats?.bestBowling || player.stats?.bestBowlingFigures)}</b></span><span>4W / 5W <b>{stat(player.stats?.fourWicketHauls)} / {stat(player.stats?.fiveWicketHauls)}</b></span>
            </div></details>
          </article>)}
          {!presentation.length && <div className="xi-broadcast-empty"><Sparkles size={22}/><strong>No players in this franchise yet</strong><span>Players will appear here as they join the squad.</span></div>}
        </div>
      </section>
      <section className="xi-broadcast-footer">
        <div className="xi-broadcast-impact"><span>RECOMMENDED IMPACT PLAYER</span><strong>{impact?.name || 'Not available yet'}</strong>{impact && <small>{squad.find(player => player.playerId === impact.playerId)?.role || 'Verified squad member'}</small>}</div>
        <div className="xi-broadcast-validation"><ShieldCheck size={17}/><span>{complete ? '11 selected players · validated saved lineup' : `${squad.length} actual squad members shown; no selection or player is fabricated.`}</span></div>
      </section>
      {!!rankings.length && <section className="xi-broadcast-rankings"><h3><Trophy size={17}/> FINAL FRANCHISE RANKINGS</h3><div>{rankings.map(team => <button type="button" key={team.teamName} onClick={() => setSelectedTeam(team.teamName)}><b>{team.rank}</b><img src={`/logos/${team.teamName.toLowerCase()}.png`} alt=""/><span>{team.teamName}</span><strong>{score(team.squadStrength)}/10</strong></button>)}</div></section>}
      <div className="xi-broadcast-updated"><RefreshCw size={12}/> Refreshes automatically while the auction is active{updatedAt ? ` · Updated ${updatedAt.toLocaleTimeString()}` : ''}</div>
    </>}
  </main>;
}
