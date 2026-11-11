import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, LoaderCircle, LockKeyhole, RefreshCw, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import PlayerPortrait from '../components/PlayerPortrait';
import { resolvePlayerPhoto } from '../auction/playerPhoto';
import './PlayingXIBroadcast.css';

const TERMINAL = new Set(['EXITED', 'AUTO_COMPLETED', 'HOST_COMPLETED']);
const CATEGORY_LABELS = [
  ['batting', 'Batting strength', 25], ['bowling', 'Bowling strength', 25],
  ['allRounders', 'All-rounders', 15], ['squadBalance', 'Squad balance', 15],
  ['overseasCombination', 'Overseas combination', 10], ['benchImpact', 'Bench & Impact Player', 10]
];
const score = value => value == null || value === '' || !Number.isFinite(Number(value)) ? '—' : Number(value).toFixed(2);
const selectionOf = record => {
  const xi = record?.locked && record?.finalXI?.playingXI?.length
    ? record.finalXI.playingXI
    : record?.customLineup?.playingXI?.length
      ? record.customLineup.playingXI
      : record?.matchDayXI?.length === 11
        ? record.matchDayXI
        : record?.aiRecommendation?.playingXI || [];
  return {
    playingXI: xi.map(player => typeof player === 'string' ? player : player.playerId).filter(Boolean).slice(0, 11),
    impactPlayerId: record?.locked ? record.finalXI?.impactPlayerId || '' : record?.customLineup?.impactPlayer?.playerId || record?.aiRecommendation?.impactPlayer?.playerId || '',
    impactReplacesPlayerId: record?.customLineup?.impactReplacesPlayer?.playerId || record?.aiRecommendation?.impactReplacesPlayer?.playerId || ''
  };
};
const selectionKey = selection => JSON.stringify({
  playingXI: selection?.playingXI || [],
  impactPlayerId: selection?.impactPlayerId || '',
  impactReplacesPlayerId: selection?.impactReplacesPlayerId || ''
});
const roleGroup = player => {
  if (player.isWicketkeeper) return 'Wicketkeepers';
  const role = String(player.role || '').toLowerCase();
  if (/all.?round/.test(role)) return 'All-rounders';
  if (/bowl|spinner|fast/.test(role)) return 'Bowlers';
  if (/bat/.test(role)) return 'Batters';
  return 'Other';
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
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load the room Playing XI.');
    }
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
  const canEdit = Boolean(own && TERMINAL.has(active?.status) && !locked);
  const squad = useMemo(() => active?.squad || [], [active?.squad]);
  const playerById = useMemo(() => new Map(squad.map(player => [String(player.playerId), player])), [squad]);
  const serverSelection = useMemo(() => selectionOf(active), [active]);
  const draft = drafts[selectedTeam] || serverSelection;
  const selectedIds = (locked && active?.finalXI?.playingXI?.length
    ? active.finalXI.playingXI.map(player => player.playerId)
    : draft.playingXI).slice(0, 11);
  const selectedPlayers = selectedIds.map(id => playerById.get(String(id))).filter(Boolean).slice(0, 11);
  const impactId = locked ? active?.finalXI?.impactPlayerId : draft.impactPlayerId;
  const impact = playerById.get(String(impactId || '')) || null;
  const selectedOverseas = selectedPlayers.filter(player => player.isOverseas === true).length;
  const managerXI = active?.customLineup;
  const managerAnalysisMatches = Boolean(managerXI?.rating != null && selectionKey({
    playingXI: managerXI.playingXI?.map(player => player.playerId),
    impactPlayerId: managerXI.impactPlayer?.playerId,
    impactReplacesPlayerId: managerXI.impactReplacesPlayer?.playerId
  }) === selectionKey(draft));
  const displayedCustomRating = managerAnalysisMatches ? managerXI.rating : null;
  const selectedGroups = ['Wicketkeepers', 'Batters', 'All-rounders', 'Bowlers', 'Other']
    .map(label => ({ label, players: selectedPlayers.filter(player => roleGroup(player) === label) }))
    .filter(group => group.players.length);
  const needsAnalysis = draft.playingXI.length === 11 && Boolean(draft.impactPlayerId && draft.impactReplacesPlayerId);

  const updateDraft = update => setDrafts(current => {
    const previous = current[selectedTeam] || selectionOf(active);
    return { ...current, [selectedTeam]: typeof update === 'function' ? update(previous) : update };
  });

  const togglePlayer = playerId => {
    updateDraft(current => {
      const playingXI = current.playingXI.includes(playerId)
        ? current.playingXI.filter(id => id !== playerId)
        : current.playingXI.length < 11 ? [...current.playingXI, playerId] : current.playingXI;
      return {
        ...current,
        playingXI,
        impactPlayerId: playingXI.includes(current.impactPlayerId) ? '' : current.impactPlayerId,
        impactReplacesPlayerId: playingXI.includes(current.impactReplacesPlayerId) ? current.impactReplacesPlayerId : ''
      };
    });
    setMessage('');
  };

  const saveDraft = async () => {
    await api.put(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/custom`, draft);
    await refresh();
    setMessage('Playing XI draft saved. Ratings update only after analysis.');
  };

  const analyseDraft = async () => {
    setBusy('analyse'); setError(''); setMessage('');
    try {
      await api.put(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/custom`, draft);
      const { data } = await api.post(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/custom/analyse`);
      if (data?.pending) setMessage('Analysis is queued. This page will update when it completes.');
      else if (data?.analysis?.weightedScore == null) setError('Analysis completed without a rating. Please retry.');
      else setMessage(`XI analysis complete: ${score(data.analysis.weightedScore)}/10.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Playing XI analysis failed. Your public Squad Strength is unchanged.');
    } finally { setBusy(''); }
  };

  const runSave = async () => {
    setBusy('save'); setError(''); setMessage('');
    try { await saveDraft(); }
    catch (requestError) { setError(requestError.response?.data?.message || 'Could not save the Playing XI draft.'); }
    finally { setBusy(''); }
  };

  if (!dashboard && !error) return <main className="xi-broadcast xi-loading"><LoaderCircle size={20}/> Loading room lineups…</main>;

  return <main className="xi-broadcast">
    <header className="xi-broadcast-top">
      <Link to={`/auction/${encodeURIComponent(roomCode)}`}><ArrowLeft size={16}/> LIVE AUCTION</Link>
      <span>{roomCode} · {dashboard?.edition === '2026-mini' ? '2026 MINI AUCTION' : '2025 MEGA AUCTION'}</span>
    </header>
    {error && <p className="xi-broadcast-error" role="alert">{error}</p>}
    {message && <p className="xi-broadcast-message" role="status"><ShieldCheck size={15}/>{message}</p>}
    {active ? <div className="xi-workspace">
      <aside className="xi-selector">
        <div className="xi-selector-head">
          <div className="xi-franchise"><img src={`/logos/${active.teamName.toLowerCase()}.png`} alt={`${active.teamName} logo`}/><div><small>FRANCHISE SQUAD</small><strong>{active.teamName}</strong></div></div>
          <label className="xi-team-select"><span>VIEW FRANCHISE</span><select value={selectedTeam} onChange={event => { setSelectedTeam(event.target.value); setMessage(''); setError(''); }} aria-label="View franchise XI">{teams.map(team => <option key={team.teamName} value={team.teamName}>{team.teamName}</option>)}</select></label>
          <div className="xi-selector-count"><Users size={15}/><b>{own && canEdit ? draft.playingXI.length : selectedPlayers.length}/11</b><span>selected</span><small>{squad.length} squad players</small></div>
        </div>
        {own && locked && <div className="xi-lock-note"><LockKeyhole size={14}/> XI locked · version {active.lockedVersion}</div>}
        {own && !canEdit && !locked && <div className="xi-lock-note">Selection editing becomes available after the franchise analysis is completed.</div>}
        <div className="xi-roster" aria-label={`${active.teamName} complete squad`}>
          {squad.map(player => {
            const checked = draft.playingXI.includes(player.playerId);
            const photoCandidates = resolvePlayerPhoto(player, photoRecordsById[player.playerId] || player);
            return <button key={player.playerId} type="button" className={`xi-roster-player ${checked ? 'is-selected' : ''}`} onClick={() => togglePlayer(player.playerId)} disabled={!canEdit || (!checked && draft.playingXI.length >= 11)} aria-pressed={checked}>
              <PlayerPortrait name={player.name} player={player} photoCandidates={photoCandidates} className="xi-thumb" loading="lazy"/>
              <span className="xi-roster-copy"><strong>{player.name}</strong><small>{player.role || 'Role unverified'}{player.country ? ` · ${player.country}` : ''}</small></span>
              <span className={`xi-check ${checked ? 'is-checked' : ''}`} aria-hidden="true">{checked && <Check size={13}/>}</span>
            </button>;
          })}
          {!squad.length && <p className="xi-empty-roster">No players are saved for this franchise yet.</p>}
        </div>
        {own && canEdit && <div className="xi-edit-controls">
          <label>IMPACT PLAYER <select value={draft.impactPlayerId} onChange={event => updateDraft(current => ({ ...current, impactPlayerId: event.target.value }))}>
            <option value="">Choose a separate player</option>{squad.filter(player => !draft.playingXI.includes(player.playerId)).map(player => <option key={player.playerId} value={player.playerId}>{player.name} · {player.role || 'Role unverified'}</option>)}
          </select></label>
          <label>REPLACES IN THE XI <select value={draft.impactReplacesPlayerId} onChange={event => updateDraft(current => ({ ...current, impactReplacesPlayerId: event.target.value }))}>
            <option value="">Choose XI player</option>{draft.playingXI.map(id => <option key={id} value={id}>{playerById.get(id)?.name || id}</option>)}
          </select></label>
          <div className="xi-edit-summary"><span>{selectedOverseas}/4 overseas players</span><span>{draft.playingXI.length === 11 ? '11 unique IDs selected' : `${11 - draft.playingXI.length} more needed`}</span></div>
          <div className="xi-edit-buttons"><button type="button" className="xi-save" disabled={Boolean(busy)} onClick={runSave}>{busy === 'save' ? 'SAVING…' : 'SAVE DRAFT'}</button><button type="button" className="xi-analyse" disabled={Boolean(busy) || !needsAnalysis} onClick={analyseDraft}><Sparkles size={14}/>{busy === 'analyse' ? 'ANALYSING…' : 'ANALYSE MY XI'}</button></div>
        </div>}
      </aside>

      <section className="xi-stage">
        <header className="xi-stage-head">
          <div className="xi-stage-brand"><img src={`/logos/${active.teamName.toLowerCase()}.png`} alt=""/><div><small>{active.teamName} · {active.edition === '2026-mini' ? '2026 MINI AUCTION' : '2025 MEGA AUCTION'}</small><h1>PLAYING XI</h1></div></div>
          <div className={`xi-status ${selectedPlayers.length === 11 ? 'is-complete' : ''}`}><span>{selectedPlayers.length}/11 SELECTED</span><strong>{selectedPlayers.length === 11 ? 'LINEUP READY' : 'LINEUP INCOMPLETE'}</strong></div>
        </header>

        <div className="xi-rating-strip">
          <div><small>FINAL PUBLIC SQUAD STRENGTH</small><strong>{active.squadStrength == null ? 'Not rated' : `${score(active.squadStrength)}/10`}</strong></div>
          <div><small>AI RECOMMENDED XI</small><strong>{active.aiRecommendation?.rating == null ? 'Not analysed' : `${score(active.aiRecommendation.rating)}/10`}</strong></div>
          <div className={managerAnalysisMatches ? 'is-rated' : 'is-pending'}><small>MANAGER CUSTOM XI</small><strong>{displayedCustomRating == null ? 'Not rated for this selection' : `${score(displayedCustomRating)}/10`}</strong>{managerAnalysisMatches && managerXI.analysisVersion && <em>Version {managerXI.analysisVersion}</em>}</div>
          <div><small>MATCH DAY XI</small><strong>{active.matchDayRating == null ? 'Not separately rated' : `${score(active.matchDayRating)}/10`}</strong></div>
        </div>

        {managerAnalysisMatches && managerXI.categoryScores && <section className="xi-categories" aria-label="Custom XI category ratings">
          <header><b>Selected XI rating categories</b><span>Weighted by backend</span></header>
          <div>{CATEGORY_LABELS.map(([key, label, weight]) => <div className="xi-category" key={key}><span>{label}<small>{weight}%</small></span><b>{score(managerXI.categoryScores[key])}/10</b><i><em style={{ width: `${Math.max(0, Math.min(100, Number(managerXI.categoryScores[key] || 0) * 10))}%` }}/></i></div>)}</div>
        </section>}

        <div className="xi-pitch">
          <div className="xi-pitch-center" aria-hidden="true"><i/><b/></div>
          <div className="xi-formation">
            {selectedGroups.map(group => <section className={`xi-formation-row is-${group.label.toLowerCase().replace(/[^a-z]+/g, '-')}`} key={group.label} aria-label={group.label}>
              {group.players.map(player => <article className="xi-player-card" key={player.playerId}>
                <div className="xi-player-photo-wrap"><PlayerPortrait name={player.name} player={player} photoCandidates={resolvePlayerPhoto(player, photoRecordsById[player.playerId] || player)} className="xi-broadcast-photo" loading="eager"/><span>{String(selectedPlayers.indexOf(player) + 1).padStart(2, '0')}</span></div>
                <strong>{player.name}</strong><small>{player.role || 'Role unverified'}</small>
                {player.isWicketkeeper && <em>WICKETKEEPER</em>}
              </article>)}
            </section>)}
            {!selectedPlayers.length && <div className="xi-no-selection"><Users size={27}/><strong>No players selected yet</strong><span>Choose players in the squad panel to build the broadcast XI.</span></div>}
          </div>
          {impact && <aside className="xi-impact-card"><span>IMPACT PLAYER</span><PlayerPortrait name={impact.name} player={impact} photoCandidates={resolvePlayerPhoto(impact, photoRecordsById[impact.playerId] || impact)} className="xi-impact-photo" loading="eager"/><div><strong>{impact.name}</strong><small>{impact.role || 'Role unverified'} · separate from the XI</small></div></aside>}
          <footer className="xi-pitch-footer"><span><ShieldCheck size={13}/> Verified squad profiles · no players or images are invented</span><small>{updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}` : 'Loading room data'}</small></footer>
        </div>
      </section>
    </div> : <div className="xi-no-selection">This franchise is not available in the room dashboard.</div>}
    {dashboard?.rankings?.length > 0 && <section className="xi-rankings"><small>FINAL FRANCHISE RANKINGS</small>{dashboard.rankings.map(team => <span key={team.teamName}>{team.rank}. {team.teamName} <b>{score(team.squadStrength)}/10</b></span>)}</section>}
    <div className="xi-refresh"><RefreshCw size={11}/> Room updates automatically · auction timers continue while this page is open</div>
  </main>;
}
