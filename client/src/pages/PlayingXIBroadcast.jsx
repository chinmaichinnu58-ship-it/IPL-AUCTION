import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Home, LoaderCircle, LockKeyhole, RefreshCw, ShieldCheck, Sparkles, Users, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import PlayerPortrait from '../components/PlayerPortrait';
import { resolvePlayerPhoto } from '../auction/playerPhoto';
import { PageBackground } from '../components/ui';
import './PlayingXIBroadcast.css';

const TERMINAL = new Set(['EXITED', 'AUTO_COMPLETED', 'HOST_COMPLETED']);
const selectionOf = record => {
  const xi = record?.locked && record?.finalXI?.playingXI?.length
    ? record.finalXI.playingXI
    : record?.customLineup?.playingXI?.length
      ? record.customLineup.playingXI
      : record?.matchDayXI?.length === 11 ? record.matchDayXI : record?.aiRecommendation?.playingXI || [];
  return {
    playingXI: xi.map(player => typeof player === 'string' ? player : player.playerId).filter(Boolean).slice(0, 11),
    impactPlayerId: record?.locked ? record.finalXI?.impactPlayerId || '' : record?.customLineup?.impactPlayer?.playerId || record?.aiRecommendation?.impactPlayer?.playerId || '',
    impactReplacesPlayerId: record?.customLineup?.impactReplacesPlayer?.playerId || record?.aiRecommendation?.impactReplacesPlayer?.playerId || ''
  };
};

export default function PlayingXIBroadcast({ roomCode, userTeam }) {
  const [dashboard, setDashboard] = useState(null);
  const [photoRecordsById, setPhotoRecordsById] = useState({});
  const [selectedTeam, setSelectedTeam] = useState(userTeam || '');
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const { data } = await api.get(`/franchise-exits/${encodeURIComponent(roomCode)}/dashboard`);
      setDashboard(data);
      setSelectedTeam(current => (data.teams || []).some(team => team.teamName === current) ? current : data.teams?.[0]?.teamName || '');
      setUpdatedAt(new Date());
      setError('');
    } catch (requestError) { setError(requestError.response?.data?.message || 'Could not load the room Playing XI.'); }
  }, [roomCode]);

  useEffect(() => {
    let live = true;
    const poll = () => { if (live) void refresh(); };
    const initial = window.setTimeout(poll, 0);
    const timer = window.setInterval(poll, 6000);
    return () => { live = false; window.clearTimeout(initial); window.clearInterval(timer); };
  }, [refresh]);

  useEffect(() => {
    let live = true;
    if (!dashboard?.edition) return () => { live = false; };
    api.get(`/pool/${encodeURIComponent(roomCode)}`).then(({ data }) => {
      if (!live) return;
      const records = {};
      (Array.isArray(data) ? data : []).forEach(player => {
        const stableId = player.catalogId != null ? `${dashboard.edition}-${player.catalogId}` : String(player._id || '');
        if (stableId) records[stableId] = player;
      });
      setPhotoRecordsById(records);
    }).catch(() => {});
    return () => { live = false; };
  }, [roomCode, dashboard?.edition]);

  const teams = useMemo(() => dashboard?.teams || [], [dashboard?.teams]);
  const active = useMemo(() => teams.find(team => team.teamName === selectedTeam) || null, [teams, selectedTeam]);
  const own = selectedTeam === userTeam;
  const locked = Boolean(active?.locked);
  const canEdit = Boolean(own && !locked);
  const canAnalyse = Boolean(own && TERMINAL.has(active?.status) && !locked);
  const squad = useMemo(() => active?.squad || [], [active?.squad]);
  const playerById = useMemo(() => new Map(squad.map(player => [String(player.playerId), player])), [squad]);
  const serverSelection = useMemo(() => selectionOf(active), [active]);
  const draft = drafts[selectedTeam] || serverSelection;
  const selectedIds = (locked && active?.finalXI?.playingXI?.length ? active.finalXI.playingXI.map(player => player.playerId) : draft.playingXI).slice(0, 11);
  const selectedPlayers = selectedIds.map(id => playerById.get(String(id))).filter(Boolean).slice(0, 11);
  const selectedOverseas = selectedPlayers.filter(player => player.isOverseas === true).length;
  const unverifiedNationality = selectedPlayers.some(player => player.isOverseas == null);
  const canRunAnalysis = canAnalyse && draft.playingXI.length === 11 && Boolean(draft.impactPlayerId && draft.impactReplacesPlayerId);

  const updateDraft = update => setDrafts(current => {
    const previous = current[selectedTeam] || selectionOf(active);
    return { ...current, [selectedTeam]: typeof update === 'function' ? update(previous) : update };
  });
  const togglePlayer = playerId => {
    updateDraft(current => {
      const playingXI = current.playingXI.includes(playerId)
        ? current.playingXI.filter(id => id !== playerId)
        : current.playingXI.length < 11 ? [...current.playingXI, playerId] : current.playingXI;
      return { ...current, playingXI, impactPlayerId: playingXI.includes(current.impactPlayerId) ? '' : current.impactPlayerId, impactReplacesPlayerId: playingXI.includes(current.impactReplacesPlayerId) ? current.impactReplacesPlayerId : '' };
    });
    setMessage('');
  };
  const saveDraft = async () => {
    await api.put(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/custom`, draft);
    await refresh();
    setMessage(`${draft.playingXI.length}/11 player lineup saved.`);
  };
  const runSave = async () => {
    setBusy('save'); setError(''); setMessage('');
    try { await saveDraft(); }
    catch (requestError) { setError(requestError.response?.data?.message || 'Could not save the Playing XI draft.'); }
    finally { setBusy(''); }
  };
  const analyseDraft = async () => {
    setBusy('analyse'); setError(''); setMessage('');
    try {
      await saveDraft();
      const { data } = await api.post(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/custom/analyse`);
      setMessage(data?.pending ? 'Analysis is queued. The lineup stays editable.' : 'XI analysis completed.');
      await refresh();
    } catch (requestError) { setError(requestError.response?.data?.message || 'Playing XI analysis failed.'); }
    finally { setBusy(''); }
  };

  if (!dashboard && !error) return <PageBackground><main className="xi-broadcast xi-loading"><LoaderCircle size={20}/> Loading room lineups…</main></PageBackground>;
  return <PageBackground><main className="xi-broadcast">
    <header className="xi-broadcast-top"><div className="xi-broadcast-nav-row"><Link to="/"><Home size={15}/> Home</Link><span>/</span><Link to={`/auction/${encodeURIComponent(roomCode)}`}><ArrowLeft size={16}/> Live auction</Link></div><span>{roomCode} · {dashboard?.edition === '2026-mini' ? '2026 MINI AUCTION' : '2025 MEGA AUCTION'}</span></header>
    {error && <p className="xi-broadcast-error" role="alert">{error}</p>}
    {message && <p className="xi-broadcast-message" role="status"><ShieldCheck size={15}/>{message}</p>}
    {active ? <div className="xi-workspace">
      <aside className="xi-selector">
        <div className="xi-selector-head">
          <div className="xi-franchise"><img src={`/logos/${active.teamName.toLowerCase()}.png`} alt={`${active.teamName} logo`}/><div><small>Franchise squad</small><strong>{active.teamName}</strong></div></div>
          <label className="xi-team-select"><span>View franchise</span><select value={selectedTeam} onChange={event => { setSelectedTeam(event.target.value); setMessage(''); setError(''); }} aria-label="View franchise XI">{teams.map(team => <option key={team.teamName} value={team.teamName}>{team.teamName}</option>)}</select></label>
          <div className="xi-selector-count"><Users size={15}/><b>{own && canEdit ? draft.playingXI.length : selectedPlayers.length}/11</b><span>selected</span><small>{squad.length} eligible squad player{squad.length === 1 ? '' : 's'}</small></div>
        </div>
        {own && locked && <div className="xi-lock-note"><LockKeyhole size={14}/> Final XI locked · version {active.lockedVersion}</div>}
        {own && !locked && <div className="xi-edit-note">Select from any purchased player now. Your draft can be incomplete and remains editable during the auction.</div>}
        <div className="xi-roster" aria-label={`${active.teamName} squad`}>
          {squad.map(player => {
            const checked = draft.playingXI.includes(player.playerId);
            return <button key={player.playerId} type="button" className={`xi-roster-player ${checked ? 'is-selected' : ''}`} onClick={() => togglePlayer(player.playerId)} disabled={!canEdit || (!checked && draft.playingXI.length >= 11)} aria-pressed={checked}>
              <PlayerPortrait name={player.name} player={player} photoCandidates={resolvePlayerPhoto(player, photoRecordsById[player.playerId] || player)} className="xi-thumb" loading="lazy"/>
              <span className="xi-roster-copy"><strong>{player.name}</strong><small>{player.role || 'Role unverified'}{player.country ? ` · ${player.country}` : ''}</small></span><span className={`xi-check ${checked ? 'is-checked' : ''}`} aria-hidden="true">{checked && <Check size={13}/>}</span>
            </button>;
          })}
          {!squad.length && <p className="xi-empty-roster">No purchased players are available for this franchise yet.</p>}
        </div>
        {own && canEdit && <div className="xi-edit-controls"><div className="xi-edit-summary"><span>{selectedOverseas}/4 overseas players</span><span>{draft.playingXI.length === 11 ? 'Complete XI' : `${11 - draft.playingXI.length} places open`}</span></div><div className="xi-edit-buttons">{unverifiedNationality && <span>Nationality needs verification.</span>}{selectedOverseas > 4 && <span>Overseas limit exceeded.</span>}<button type="button" className="xi-save" disabled={Boolean(busy)} onClick={runSave}>{busy === 'save' ? 'Saving…' : 'Save lineup'}</button><button type="button" className="xi-analyse" disabled={Boolean(busy) || !canRunAnalysis} title={canRunAnalysis ? 'Analyse this complete XI' : 'Analysis needs 11 players and an Impact Player after franchise analysis'} onClick={analyseDraft}><Sparkles size={14}/>{busy === 'analyse' ? 'Analysing…' : 'Analyse complete XI'}</button></div></div>}
      </aside>
      <section className="xi-stage">
        <header className="xi-stage-head"><div className="xi-stage-brand"><img src={`/logos/${active.teamName.toLowerCase()}.png`} alt=""/><div><small>{active.teamName} · team management</small><h1>Playing XI</h1></div></div><div className={`xi-status ${selectedPlayers.length === 11 ? 'is-complete' : ''}`}><span>{selectedPlayers.length}/11 selected</span><strong>{selectedPlayers.length === 11 ? 'Lineup ready' : 'Lineup incomplete'}</strong></div></header>
        <section className="xi-lineup" aria-label={`${active.teamName} selected Playing XI`}><div className="xi-lineup-heading"><div><span>Selected lineup</span><p>Choose up to eleven eligible players. Changes update immediately.</p></div><strong>{selectedPlayers.length}/11</strong></div><div className="xi-lineup-cards">
          {selectedPlayers.map((player, index) => <article className="xi-player-card" key={player.playerId}><span className="xi-player-order">{String(index + 1).padStart(2, '0')}</span><PlayerPortrait name={player.name} player={player} photoCandidates={resolvePlayerPhoto(player, photoRecordsById[player.playerId] || player)} className="xi-broadcast-photo" loading="eager"/><div className="xi-player-copy"><strong>{player.name}</strong><small>{player.role || 'Role unverified'}</small><small>{player.country || 'Nationality unverified'}</small></div>{canEdit && <button type="button" className="xi-remove-player" onClick={() => togglePlayer(player.playerId)} aria-label={`Remove ${player.name} from Playing XI`}><X size={15}/></button>}</article>)}
          {!selectedPlayers.length && <div className="xi-no-selection"><Users size={27}/><strong>No players selected yet</strong><span>Use the squad list to build a lineup as players join your franchise.</span></div>}
        </div></section>
        <footer className="xi-lineup-footer"><span><ShieldCheck size={13}/> Only players in this franchise’s current squad can be selected.</span><small>{updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}` : 'Loading room data'}</small></footer>
      </section>
    </div> : <div className="xi-no-selection">This franchise is not available in the room dashboard.</div>}
    <div className="xi-refresh"><RefreshCw size={11}/> Squad changes refresh automatically while the auction continues.</div>
  </main></PageBackground>;
}
