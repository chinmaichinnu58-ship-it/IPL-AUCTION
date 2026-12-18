import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowLeftRight, ArrowUp, Check, Home, LoaderCircle, Save, Shield, Swords, Users, Volleyball } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import useRoomSocket from '../hooks/useRoomSocket';
import PlayerPortrait from '../components/PlayerPortrait';
import usePlayerRatings from '../hooks/usePlayerRatings';
import { PageBackground } from '../components/ui';
import './TeamHQ.css';

const playerName = player => player?.playerName || player?.name || '';
const playerId = player => String(player?.playerId || player?._id || '');
const nationality = player => { const country = String(player?.country || '').trim().toLowerCase(); const derived = country && !['unknown', 'unverified', 'n/a', 'null'].includes(country) ? country !== 'india' : null; const explicit = typeof player?.isOverseas === 'boolean' ? player.isOverseas : null; return derived !== null && explicit !== null && derived !== explicit ? null : explicit ?? derived; };
const keyName = value => String(value || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export default function TeamHQ({ roomCode, userTeam, playingXIOnly = false }) {
  const socket = useRoomSocket(roomCode, userTeam, sessionStorage.getItem('ipl_is_host') === 'true');
  const [team, setTeam] = useState(null);
  const [lineup, setLineup] = useState({ playingXI: [], battingOrder: [], bowlingOptions: [], impactRules: { maxOverseasPlayers: 4 } });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [squadSearch, setSquadSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [captainChoice, setCaptainChoice] = useState('');
  const [captainSaving, setCaptainSaving] = useState(false);
  const { ratingFor } = usePlayerRatings(team?.squad || []);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [teamResult, lineupResult] = await Promise.all([
        api.get(`/teams/name/${encodeURIComponent(userTeam)}/${encodeURIComponent(roomCode)}`),
        api.get(`/teams/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/lineup`)
      ]);
      setTeam(teamResult.data);
      const roster = teamResult.data.squad || [];
      const toId = value => { const matches = roster.filter(p => playerId(p) === value || playerName(p) === value); return matches.length === 1 ? playerId(matches[0]) : ''; };
      const data = lineupResult.data;
      setLineup({ ...data, playingXI: (data.playingXI || []).map(toId).filter(Boolean), battingOrder: (data.battingOrder || []).map(toId).filter(Boolean), bowlingOptions: (data.bowlingOptions || []).map(toId).filter(Boolean),
        ...Object.fromEntries(['captain','viceCaptain','wicketKeeper','impactPlayer','impactReplaces'].map(key => [key, toId(data[key])])) });
    } catch (error) {
      setMessage(error.response?.data?.message || 'Could not load team data. Rejoin the room to refresh your session.');
    } finally { setLoading(false); }
  }, [roomCode, userTeam]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const refresh = () => load(true);
    const refreshIfTeamChanged = data => {
      if (String(data?.roomId || '').toUpperCase() !== String(roomCode || '').toUpperCase()) return;
      if ([data?.teamName, data?.rtmTeam, data?.winningTeam, data?.targetTeam, data?.trade?.fromTeam, data?.trade?.toTeam]
        .some(team => String(team || '').toUpperCase() === String(userTeam || '').toUpperCase())) refresh();
    };
    socket.on('retentionUpdated', refreshIfTeamChanged);
    socket.on('rtmDecisionResult', refreshIfTeamChanged);
    socket.on('auctionAdvanced', refreshIfTeamChanged);
    socket.on('playerSold', refreshIfTeamChanged);
    socket.on('tradeUpdated', refreshIfTeamChanged);
    socket.on('teamLineupUpdated', refreshIfTeamChanged);
    socket.on('franchiseAnalysisCompleted', refreshIfTeamChanged);
    socket.on('xiLocked', refreshIfTeamChanged);
    socket.on('xiReopened', refreshIfTeamChanged);
    return () => {
      socket.off('retentionUpdated', refreshIfTeamChanged);
      socket.off('rtmDecisionResult', refreshIfTeamChanged);
      socket.off('auctionAdvanced', refreshIfTeamChanged);
      socket.off('playerSold', refreshIfTeamChanged);
      socket.off('tradeUpdated', refreshIfTeamChanged);
      socket.off('teamLineupUpdated', refreshIfTeamChanged);
      socket.off('franchiseAnalysisCompleted', refreshIfTeamChanged);
      socket.off('xiLocked', refreshIfTeamChanged);
      socket.off('xiReopened', refreshIfTeamChanged);
    };
  }, [load, roomCode, socket, userTeam]);

  const squad = useMemo(() => team?.squad || [], [team]);
  const byName = useMemo(() => new Map(squad.map(player => [keyName(playerId(player)), player])), [squad]);
  const selected = lineup.playingXI || [];
  const selectedKeys = new Set(selected.map(keyName));
  const officialSeasonCaptain = team?.seasonCaptain?.announcementStatus !== 'PENDING' ? team?.seasonCaptain?.playerName : '';
  const officialSeasonCaptainId = playerId(squad.find(p => playerName(p) === officialSeasonCaptain));
  const officialSeasonCaptainKey = keyName(officialSeasonCaptainId);
  useEffect(() => {
    if (!officialSeasonCaptainKey || !selectedKeys.has(officialSeasonCaptainKey)) return;
    setLineup(current => keyName(current.captain) === officialSeasonCaptainKey ? current : { ...current, captain: officialSeasonCaptainId });
  }, [officialSeasonCaptainId, officialSeasonCaptainKey, selectedKeys]);
  const availableBench = squad.filter(player => !selectedKeys.has(keyName(playerId(player))));
  const impact = lineup.impactPlayer || '';
  const roleMatches = (player, filter) => {
    if (filter === 'ALL') return true;
    const role = String(player?.role || '').toLowerCase();
    if (filter === 'BATTER') return role.includes('bat');
    if (filter === 'BOWLER') return role.includes('bowl');
    if (filter === 'ALL-ROUNDER') return role.includes('all') || role.includes('round');
    return role.includes('keeper') || role.includes('wicket');
  };
  const visibleSquad = squad.filter(player => {
    const query = squadSearch.trim().toLowerCase();
    const matchesQuery = !query || playerName(player).toLowerCase().includes(query) || String(player.role || '').toLowerCase().includes(query) || String(player.country || '').toLowerCase().includes(query);
    return matchesQuery && roleMatches(player, roleFilter);
  });

  const toggleXI = player => {
    const name = playerId(player);
    const exists = selectedKeys.has(keyName(name));
    if (!exists && selected.length >= 11) return setMessage('Playing XI is full. Remove a player before adding another.');
    setMessage('');
    const next = exists ? selected.filter(item => keyName(item) !== keyName(name)) : [...selected, name];
    setLineup(current => ({
      ...current,
      playingXI: next,
      battingOrder: next,
      bowlingOptions: (current.bowlingOptions || []).filter(item => next.some(nameItem => keyName(nameItem) === keyName(item))),
      ...(next.some(item => keyName(item) === keyName(current.wicketKeeper)) ? {} : { wicketKeeper: '' }),
      ...(officialSeasonCaptainKey && next.some(item => keyName(item) === officialSeasonCaptainKey)
        ? { captain: officialSeasonCaptainId }
        : (next.some(item => keyName(item) === keyName(current.captain)) ? {} : { captain: '' })),
      ...(next.some(item => keyName(item) === keyName(current.viceCaptain)) ? {} : { viceCaptain: '' })
    }));
  };

  const reorder = (name, direction) => {
    const order = [...(lineup.battingOrder?.length ? lineup.battingOrder : selected)];
    const index = order.findIndex(item => keyName(item) === keyName(name));
    const target = index + direction;
    if (index < 0 || target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    setLineup(current => ({ ...current, battingOrder: order }));
  };

  const selectCaptain = name => {
    if (officialSeasonCaptainKey && keyName(name) !== officialSeasonCaptainKey) {
      setMessage(`${officialSeasonCaptain} is the announced season captain and must lead the match XI when selected.`);
      return;
    }
    setLineup(current => ({ ...current, captain: keyName(current.captain) === keyName(name) ? '' : name, ...(keyName(current.viceCaptain) === keyName(name) ? { viceCaptain: '' } : {}) }));
  };
  const selectViceCaptain = name => setLineup(current => ({ ...current, viceCaptain: keyName(current.viceCaptain) === keyName(name) ? '' : name, ...(keyName(current.captain) === keyName(name) ? { captain: '' } : {}) }));

  const save = async () => {
    setSaving(true); setMessage('');
    try {
      const body = { ...lineup, battingOrder: lineup.battingOrder?.length ? lineup.battingOrder : selected };
      const { data } = await api.put(`/teams/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/lineup`, body);
      setLineup(data.lineup);
      setMessage('Playing XI and Impact Player saved to the room.');
    } catch (error) { setMessage(error.response?.data?.message || 'Could not save the lineup.'); }
    finally { setSaving(false); }
  };

  const confirmSeasonCaptain = async () => {
    const chosenName = team.seasonCaptain?.playerName || captainChoice;
    const player = squadCaptainCandidates.find(item => playerName(item) === chosenName);
    if (!player || !window.confirm(`Confirm ${chosenName} as captain of ${team.teamName} for the upcoming season?`)) return;
    setCaptainSaving(true); setMessage('');
    try {
      const { data } = await api.put(`/teams/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/season-captain`, { playerName: chosenName, announce: true });
      setTeam(current => ({ ...current, seasonCaptain: data.captain }));
      setMessage('Season captain confirmed for this room.');
    } catch (error) { setMessage(error.response?.data?.message || 'Could not confirm the season captain.'); }
    finally { setCaptainSaving(false); }
  };

  if (loading) return <PageBackground><main className="teamhq-page"><div className="teamhq-state"><LoaderCircle className="animate-spin" /> Loading Team HQ…</div></main></PageBackground>;
  if (!team) return <PageBackground><main className="teamhq-page"><div className="teamhq-state">{message || 'Team data is not available.'}<Link to={`/lobby/${roomCode}`} className="ca-btn ca-btn--primary">Return to lobby</Link></div></main></PageBackground>;

  const xiOverseas = selected.filter(name => nationality(byName.get(keyName(name))) === true).length;
  const squadCaptainCandidates = squad;
  const squadOverseasCount = squad.filter(player => nationality(player) === true).length;
  const squadIndianCount = squad.filter(player => nationality(player) === false).length;
  const purseCr = ((Number(team.purse ?? (team.edition === '2026-mini' ? 1250000000 : 1200000000))) / 10000000).toFixed(2);
  const ratedPlayers = squad.map(p => ratingFor(p)?.ratings?.overall).filter(v => v != null);
  const avgTeamRating = ratedPlayers.length ? (ratedPlayers.reduce((sum, v) => sum + v, 0) / ratedPlayers.length).toFixed(1) : '—';

  return (
    <PageBackground>
    <main className="teamhq-page">
      <header className="teamhq-header">
        <div className="teamhq-identity">
          <div className="teamhq-nav-row">
            <Link to="/" className="teamhq-back"><Home size={14} /> HOME</Link>
            <span className="teamhq-nav-divider">/</span>
            <Link to={`/auction/${roomCode}`} className="teamhq-back"><ArrowLeft size={14} /> LIVE AUCTION</Link>
            <Link to={`/playing-xi/${roomCode}`} className="teamhq-back"><Swords size={14} /> PLAYING XI</Link>
            <Link to={`/trades/${roomCode}`} className="teamhq-back"><ArrowLeftRight size={14} /> TRADES</Link>
          </div>
          <div className="teamhq-title-row"><div><span className="teamhq-kicker">{team.teamName} / {roomCode} · TEAM HQ</span><h1>Franchise <em>Headquarters</em></h1><p>Inspect your purse, squad composition, player statistics, and configure your Match Day Playing XI.</p></div></div>
          {team.seasonCaptain && <p className="teamhq-season-captain">{team.seasonCaptain.announcementStatus === 'PENDING' ? 'CAPTAIN SELECTED · ' : 'SEASON CAPTAIN · '}<strong>{team.seasonCaptain.playerName}</strong></p>}
        </div>
        <span className="teamhq-pill">{selected.length}/11 SELECTED</span>
      </header>
      <section className="teamhq-overview" aria-label="Franchise statistics">
        <div className="teamhq-stat-card"><span>REMAINING PURSE</span><strong>₹{purseCr} Cr</strong><small>Available auction balance</small></div>
        <div className="teamhq-stat-card"><span>SQUAD SIZE</span><strong>{squad.length}/25</strong><small>Signed franchise players</small></div>
        <div className="teamhq-stat-card"><span>INDIAN PLAYERS</span><strong>{squadIndianCount}</strong><small>Domestic roster strength</small></div>
        <div className="teamhq-stat-card"><span>OVERSEAS PLAYERS</span><strong>{squadOverseasCount}/8</strong><small>{xiOverseas}/4 in current XI</small></div>
        <div className="teamhq-stat-card"><span>AVG RATING</span><strong>{avgTeamRating}</strong><small>{ratedPlayers.length} rated players</small></div>
      </section>
      {team.retentionConfirmed && team.seasonCaptain?.announcementStatus === 'PENDING' && <section className="teamhq-captain-select"><div><span>CAPTAIN PENDING</span><strong>{team.seasonCaptain.playerName} is ready to be announced</strong><small>Only your franchise manager can make the global announcement.</small></div><button type="button" disabled={captainSaving} onClick={confirmSeasonCaptain}>{captainSaving ? 'ANNOUNCING…' : 'ANNOUNCE CAPTAIN'}</button></section>}
      {team.retentionConfirmed && !team.seasonCaptain && squadCaptainCandidates.length > 0 && <section className="teamhq-captain-select"><div><span>UPCOMING SEASON</span><strong>Select season captain</strong><small>Every player currently in your franchise squad is eligible.</small></div><select value={captainChoice} onChange={event => setCaptainChoice(event.target.value)}><option value="">Choose squad player</option>{squadCaptainCandidates.map(player => <option key={playerId(player)} value={playerId(player)}>{playerName(player)} · {player.role || 'Player'} · {player.country || 'N/A'}</option>)}</select>{captainChoice && (() => { const player = squadCaptainCandidates.find(item => playerName(item) === captainChoice); return player ? <span className="teamhq-captain-preview"><PlayerPortrait name={captainChoice} player={player}/><b>{captainChoice}</b></span> : null; })()}<button type="button" disabled={!captainChoice || captainSaving} onClick={confirmSeasonCaptain}>{captainSaving ? 'CONFIRMING…' : 'CONFIRM & ANNOUNCE CAPTAIN'}</button></section>}
      <div className="teamhq-layout">
        <section className="teamhq-panel teamhq-squad-panel">
          <div className="teamhq-panel-heading">
            <div><span>AVAILABLE PLAYERS</span><h2><Users size={19} /> Select your XI <small>{squad.length} eligible</small></h2></div>
          </div>
          <div className="teamhq-squad-tools">
            <input value={squadSearch} onChange={e => setSquadSearch(e.target.value)} placeholder="Search your squad" aria-label="Search squad"/>
            <div>{[['ALL','All'],['BATTER','Bat'],['BOWLER','Bowl'],['ALL-ROUNDER','All-round'],['KEEPER','WK']].map(([value,label])=><button type="button" key={value} className={roleFilter===value?'is-active':''} onClick={()=>setRoleFilter(value)}>{label}</button>)}</div>
          </div>
          <div className="teamhq-player-list">{visibleSquad.map((player, index) => {
            const name = playerName(player); const active = selectedKeys.has(keyName(playerId(player))); const rating = ratingFor(player);
            return <button key={`${keyName(name)}-${index}`} className={`teamhq-player ${active ? 'is-active' : ''}`} type="button" onClick={() => toggleXI(player)}>
              <PlayerPortrait name={playerName(player)} player={player} className="teamhq-player-photo"/>
              <span className="teamhq-player-copy">
                <strong>{playerName(player)}</strong>
                <small>{player.role || 'Player'} · {player.country || 'N/A'}</small>
                <small className="teamhq-statline">IPL {player.stats?.matches ?? 'N/A'} M · {player.stats?.runs ?? 'N/A'} R · Avg {player.stats?.average ?? 'N/A'} · SR {player.stats?.strikeRate ?? 'N/A'} · {player.stats?.wickets ?? 'N/A'} W · Econ {player.stats?.economy ?? 'N/A'}</small>
              </span>
              <span className="teamhq-rating">{rating?.ratings?.overall == null ? '—' : Math.round(rating.ratings.overall)}<small>RATING</small></span>
              <span className="teamhq-check">{active ? <Check size={15} /> : '+'}</span>
            </button>;
          })}{!visibleSquad.length && <p className="teamhq-empty">{squad.length ? 'No players match these filters.' : 'No players have been added to this team yet.'}</p>}</div>
        </section>
        <section className="teamhq-panel teamhq-xi-panel">
          <div className="teamhq-panel-heading">
            <div><span>MATCH DAY</span><h2><Swords size={19} /> Playing XI</h2></div>
            <span className="teamhq-overseas">{xiOverseas}/{lineup.impactRules?.maxOverseasPlayers ?? 4} OVERSEAS</span>
          </div>
          <div className="teamhq-lineup-list teamhq-lineup-simple">
            {selected.map((name, index) => {
              const player = byName.get(keyName(name));
              const isKeeper = keyName(name) === keyName(lineup.wicketKeeper);
              const isCaptain = keyName(name) === keyName(lineup.captain);
              const isViceCaptain = keyName(name) === keyName(lineup.viceCaptain);
              return <div className="teamhq-lineup-row" key={keyName(name)}>
                <span className="teamhq-xi-number">{String(index + 1).padStart(2, '0')}</span>
                <PlayerPortrait name={playerName(player)} player={player} className="teamhq-xi-photo"/>
                <div className="teamhq-xi-player">
                  <strong>{playerName(player)}</strong>
                  <small>{player?.role || 'Player'} · {player?.country || 'N/A'} · Rating {ratingFor(player)?.ratings?.overall == null ? '—' : Math.round(ratingFor(player).ratings.overall)}</small>
                </div>
                <div className="teamhq-xi-tags">
                  <button type="button" className={isCaptain?'is-selected':''} aria-pressed={isCaptain} title="Set captain" onClick={()=>selectCaptain(name)}>C</button>
                  <button type="button" className={isViceCaptain?'is-selected':''} aria-pressed={isViceCaptain} title="Set vice-captain" onClick={()=>selectViceCaptain(name)}>VC</button>
                  {player && /keeper|wicket/i.test(String(player.role || '')) && <button type="button" className={isKeeper?'is-selected':''} aria-pressed={isKeeper} title="Set wicketkeeper" onClick={()=>setLineup(current=>({...current,wicketKeeper:keyName(current.wicketKeeper)===keyName(name)?'':name}))}>WK</button>}
                </div>
                <div className="teamhq-xi-actions">
                  <button aria-label="Move up" disabled={index === 0} onClick={() => reorder(name,-1)}><ArrowUp size={14}/></button>
                  <button aria-label="Move down" disabled={index === selected.length - 1} onClick={() => reorder(name,1)}><ArrowDown size={14}/></button>
                </div>
              </div>;
            })}
            {selected.length === 0 && <p className="teamhq-empty">Select players from your squad to build your match XI.</p>}
          </div>
          <div className="teamhq-impact-block">
            <div className="teamhq-impact-heading"><div><span>TACTICAL CHANGE</span><strong>Impact Player</strong></div><small>Choose the bench player and the XI player they replace.</small></div>
            <div className="teamhq-impact-selectors">
              <div className="teamhq-impact-choice"><PlayerPortrait name={playerName(byName.get(keyName(impact)))} player={availableBench.find(p=>keyName(playerId(p))===keyName(impact))} className="teamhq-impact-photo"/><label>IMPACT PLAYER<select value={impact} onChange={e => setLineup({...lineup,impactPlayer:e.target.value})}><option value="">Select bench player</option>{availableBench.map(player=><option key={playerId(player)} value={playerId(player)}>{playerName(player)} · {player.country || 'N/A'}</option>)}</select></label></div>
              <span className="teamhq-impact-arrow">→</span>
              <div className="teamhq-impact-choice"><PlayerPortrait name={playerName(byName.get(keyName(lineup.impactReplaces)))} player={byName.get(keyName(lineup.impactReplaces))} className="teamhq-impact-photo"/><label>REPLACES<select value={lineup.impactReplaces || ''} onChange={e=>setLineup({...lineup,impactReplaces:e.target.value})}><option value="">Select XI player</option>{selected.map(name=><option key={keyName(name)} value={name}>{playerName(byName.get(keyName(name)))}</option>)}</select></label></div>
            </div>
          </div>
          <div className="teamhq-bowling"><div><Volleyball size={16}/><span><strong>Bowling options</strong><small>Choose players available to bowl</small></span></div><div className="bowling-chips">{selected.map(name=><button key={keyName(name)} type="button" className={(lineup.bowlingOptions||[]).some(item=>keyName(item)===keyName(name))?'is-on':''} onClick={()=>{const has=(lineup.bowlingOptions||[]).some(item=>keyName(item)===keyName(name));setLineup({...lineup,bowlingOptions:has?lineup.bowlingOptions.filter(item=>keyName(item)!==keyName(name)):[...(lineup.bowlingOptions||[]),name]})}}>{playerName(byName.get(keyName(name))).split(' ').slice(-1)[0]}</button>)}</div></div>
          <div className="teamhq-summary">
            <div className="teamhq-summary-chips"><span>{selected.length}/11 selected</span><span>{xiOverseas}/{lineup.impactRules?.maxOverseasPlayers ?? 4} overseas</span><span>C: {playerName(byName.get(keyName(lineup.captain))) || '—'}</span><span>VC: {playerName(byName.get(keyName(lineup.viceCaptain))) || '—'}</span><span>WK: {playerName(byName.get(keyName(lineup.wicketKeeper))) || '—'}</span><span>Impact: {playerName(byName.get(keyName(impact))) || '—'}</span></div>
            <div className="teamhq-validation" aria-live="polite">{selected.length!==11 && <span><Shield size={13}/> Playing XI requires 11 players.</span>}{xiOverseas>(lineup.impactRules?.maxOverseasPlayers ?? 4)&&<span><Shield size={13}/> Overseas player limit exceeded.</span>}{!lineup.captain&&<span><Shield size={13}/> Select a captain.</span>}{!lineup.viceCaptain&&<span><Shield size={13}/> Select a vice-captain.</span>}{!lineup.wicketKeeper&&<span><Shield size={13}/> Select a wicketkeeper.</span>}{(!impact||!lineup.impactReplaces)&&<span><Shield size={13}/> Complete the Impact Player selection.</span>}</div>
            <small><Shield size={13}/> Existing server validation remains authoritative for overseas and substitution rules.</small>
          </div>
          <div className="teamhq-save-row">{message && <p role="status">{message}</p>}<button type="button" onClick={save} disabled={saving}><Save size={16}/>{saving ? 'SAVING…' : 'SAVE MATCH SQUAD'}</button></div>
        </section>
      </div>
    </main>
    </PageBackground>
  );
}
