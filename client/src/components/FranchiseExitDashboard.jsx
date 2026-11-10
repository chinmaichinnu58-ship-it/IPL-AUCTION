import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, BarChart3, Check, ChevronDown, Crown, LockKeyhole, RotateCcw, ShieldCheck, Sparkles, Users } from 'lucide-react';
import api from '../services/api';
import './FranchiseExitDashboard.css';

const CATEGORY_LABELS = [
  ['batting', 'Batting strength', 25], ['bowling', 'Bowling strength', 25],
  ['allRounders', 'All-rounders', 15], ['squadBalance', 'Squad balance', 15],
  ['overseasCombination', 'Overseas combination', 10], ['benchImpact', 'Bench & Impact Player', 10]
];
const TERMINAL = new Set(['EXITED', 'AUTO_COMPLETED', 'HOST_COMPLETED']);
const isKeeper = player => player?.isWicketkeeper === true;
const score = value => Number.isFinite(Number(value)) ? Number(value).toFixed(1) : '—';

function categoryLabel(player) {
  if (isKeeper(player)) return 'Wicketkeeper';
  const role = String(player?.role || '').toLowerCase();
  if (role.includes('all-round') || role.includes('allround')) return 'All-rounder';
  if (role.includes('bowl')) return 'Bowler';
  if (role.includes('bat')) return 'Batter';
  return player?.role || 'Role unverified';
}

export default function FranchiseExitDashboard({ roomCode, userTeam, socket, isHost, onRefreshTeam }) {
  const [dashboard, setDashboard] = useState(null);
  const [draft, setDraft] = useState({ playingXI: [], impactPlayerId: '', impactReplacesPlayerId: '' });
  const [selectedTeam, setSelectedTeam] = useState(userTeam);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [audit, setAudit] = useState(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [verify, setVerify] = useState({});
  const initialized = useRef(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/franchise-exits/${encodeURIComponent(roomCode)}/dashboard`);
      setDashboard(data);
      setError('');
      if (!initialized.current) {
        const mine = data.teams?.find(team => team.teamName === userTeam);
        const base = mine?.customLineup || mine?.aiRecommendation;
        if (base) setDraft({
          playingXI: (base.playingXI || []).map(player => player.playerId),
          impactPlayerId: base.impactPlayer?.playerId || '',
          impactReplacesPlayerId: base.impactReplacesPlayer?.playerId || ''
        });
        initialized.current = true;
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load the franchise dashboard.');
    }
  }, [roomCode, userTeam]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const eventNames = [
      'franchiseExitStarted', 'aiAnalysisPending', 'aiAnalysisRetrying', 'franchiseAnalysisCompleted',
      'squadRatingPublished', 'franchiseRankingUpdated', 'customXIUpdated', 'xiLocked', 'xiReopened',
      'playerClassificationVerified', 'auctionRoomCompleted'
    ];
    const refresh = () => { load(); onRefreshTeam?.(); };
    eventNames.forEach(event => socket.on(event, refresh));
    return () => eventNames.forEach(event => socket.off(event, refresh));
  }, [socket, load, onRefreshTeam]);

  const teams = dashboard?.teams || [];
  const record = useMemo(() => teams.find(team => team.teamName === selectedTeam) || null, [teams, selectedTeam]);
  const own = useMemo(() => teams.find(team => team.teamName === userTeam) || null, [teams, userTeam]);
  const isOwner = selectedTeam === userTeam;
  const locked = Boolean(record?.locked);
  const ownLocked = Boolean(own?.locked);
  const roster = record?.squad || [];
  const ownRoster = own?.squad || [];
  const selectedOverseas = draft.playingXI.filter(id => ownRoster.find(player => player.playerId === id)?.isOverseas === true).length;
  const readyToAnalyse = draft.playingXI.length === 11 && draft.impactPlayerId && draft.impactReplacesPlayerId;
  const hasAnalysis = Boolean(own?.customLineup?.rating != null &&
    JSON.stringify(own.customLineup.playingXI?.map(player => player.playerId) || []) === JSON.stringify(draft.playingXI) &&
    own.customLineup.impactPlayer?.playerId === draft.impactPlayerId &&
    own.customLineup.impactReplacesPlayer?.playerId === draft.impactReplacesPlayerId);

  const action = async (key, callback, success) => {
    setBusy(key); setMessage(''); setError('');
    try {
      await callback();
      if (success) setMessage(success);
      await load();
      if (onRefreshTeam) onRefreshTeam();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'That action could not be completed.');
    } finally { setBusy(''); }
  };

  const beginExit = (team, hostCompletion = false) => {
    const prompt = hostCompletion
      ? `Confirm host completion for ${team.teamName}? The franchise will freeze and remain pending until AI analysis validates successfully.`
      : `Begin franchise exit for ${team.teamName}? Bidding, purse changes and trades will freeze while the squad is analysed.`;
    if (!window.confirm(prompt)) return;
    action(`exit-${team.teamName}`, () => api.post(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(team.teamName)}/exit`, { confirmHostCompletion: hostCompletion }), hostCompletion ? 'Host completion started; analysis is pending.' : 'Franchise exit started; analysis is pending.');
  };

  const togglePlayer = playerId => setDraft(current => ({
    ...current,
    playingXI: current.playingXI.includes(playerId)
      ? current.playingXI.filter(id => id !== playerId)
      : current.playingXI.length < 11 ? [...current.playingXI, playerId] : current.playingXI
  }));

  const saveDraft = async () => api.put(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/custom`, draft);

  const analyseDraft = async () => {
    if (!readyToAnalyse) return;
    await action('analyse', async () => {
      await saveDraft();
      await api.post(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/custom/analyse`);
    }, 'Custom XI analysed. Your original Squad Strength rating is unchanged.');
  };

  const retry = team => action(`retry-${team.teamName}`, () => api.post(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(team.teamName)}/retry`), 'Analysis retry queued.');

  const lockFinal = () => {
    if (!window.confirm('Lock this exact Playing XI? Only the host can reopen it.')) return;
    action('lock', async () => { await saveDraft(); await api.post(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/lock`); }, 'Final Playing XI locked.');
  };

  const reopen = team => {
    if (!window.confirm(`Reopen ${team.teamName}'s locked XI? This host action will be recorded in the audit history.`)) return;
    action(`reopen-${team.teamName}`, () => api.post(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(team.teamName)}/reopen`, { confirm: true }), 'Final XI reopened and audit recorded.');
  };

  const verifyPlayer = async (team, player) => {
    const form = verify[player.playerId] || {};
    await action(`verify-${player.playerId}`, () => api.put(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(team.teamName)}/player-classification`, {
      playerId: player.playerId, country: form.country || player.country || '', isWicketkeeper: Boolean(form.isWicketkeeper ?? player.isWicketkeeper), sourceNote: form.sourceNote || ''
    }), `Verified ${player.name}; the pending snapshot was versioned and queued again.`);
  };

  const loadAudit = async () => {
    if (!auditOpen) {
      try { const { data } = await api.get(`/franchise-exits/${encodeURIComponent(roomCode)}/host-audit`); setAudit(data); }
      catch (requestError) { setError(requestError.response?.data?.message || 'Could not load host audit records.'); }
    }
    setAuditOpen(value => !value);
  };

  const updateLockedImpact = async () => action('locked-impact', () => api.put(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/locked-impact`, {
    impactPlayerId: draft.impactPlayerId,
    impactReplacesPlayerId: draft.impactReplacesPlayerId
  }), 'Impact Player updated. The locked Playing XI is unchanged.');

  const analyseLockedImpact = async () => action('locked-impact-analysis', () => api.post(`/franchise-exits/${encodeURIComponent(roomCode)}/${encodeURIComponent(userTeam)}/custom/analyse`, {
    reassessLocked: true, impactPlayerId: draft.impactPlayerId, impactReplacesPlayerId: draft.impactReplacesPlayerId
  }), 'Locked XI Impact combination reassessed.');

  if (!dashboard && error) return <section className="fx-dashboard fx-error"><b>FRANCHISE ANALYST</b><p>{error}</p></section>;
  if (!dashboard) return <section className="fx-dashboard fx-loading"><Activity size={18}/> Loading franchise analysis…</section>;

  const stateLabel = status => ({ ACTIVE: 'Active', EXIT_PENDING: 'AI analysis pending', EXITED: 'Exited', AUTO_COMPLETED: 'Auto completed', HOST_COMPLETED: 'Host completed' }[status] || status);
  const byId = new Map(roster.map(player => [player.playerId, player]));
  const ai = record?.aiRecommendation;
  const custom = record?.customLineup;
  const displayedXI = locked ? record?.finalXI?.playingXI || [] : ai?.playingXI || [];
  const displayedImpact = locked
    ? roster.find(player => player.playerId === record?.finalXI?.impactPlayerId) || null
    : ai?.impactPlayer || null;
  const missingCountry = roster.some(player => !player.country);
  const hasKeeper = roster.some(isKeeper);

  return <section className="fx-dashboard">
    <header className="fx-head">
      <div><span className="fx-eyebrow"><Sparkles size={14}/> FRANCHISE ANALYST / {roomCode}</span><h2>Squad strength &amp; exit</h2><p>Validated ratings, public recommendations and final XI status for every franchise.</p></div>
      <div className="fx-head-status"><Activity size={15}/><span>{dashboard.auctionRoomStatus === 'COMPLETED' ? 'AUCTION COMPLETE' : dashboard.auctionRoomStatus === 'EXIT_PROCESSING' ? 'FRANCHISE EXITS IN PROGRESS' : 'ROOM LIVE'}</span></div>
    </header>

    {error && <p className="fx-notice is-error" role="alert">{error}</p>}
    {message && <p className="fx-notice is-success" role="status"><Check size={15}/>{message}</p>}

    <div className="fx-rankings">
      <div className="fx-section-heading"><div><span>LEAGUE TABLE</span><h3><Crown size={17}/> Franchise rankings</h3></div><span>{dashboard.rankings.length} rated</span></div>
      {dashboard.rankings.length ? <div className="fx-rank-grid">{dashboard.rankings.map(team => <button className={`fx-rank-card ${selectedTeam === team.teamName ? 'is-selected' : ''}`} type="button" key={team.teamName} onClick={() => setSelectedTeam(team.teamName)}>
        <span className="fx-rank-number">{String(team.rank).padStart(2, '0')}</span><img src={`/logos/${team.teamName.toLowerCase()}.png`} alt=""/><span className="fx-rank-team"><b>{team.teamName}</b><small>Squad Strength</small></span><strong>{score(team.squadStrength)}<small>/10</small></strong>
      </button>)}</div> : <div className="fx-empty-rank"><BarChart3 size={20}/><span>Ratings appear here after a franchise completes validated AI analysis.</span></div>}
    </div>

    <div className="fx-main-grid">
      <section className="fx-card fx-rating-card">
        <div className="fx-section-heading"><div><span>{record?.teamName || 'Franchise'}</span><h3>Squad Strength</h3></div><span className={`fx-status fx-status-${String(record?.status || 'ACTIVE').toLowerCase()}`}>{stateLabel(record?.status || 'ACTIVE')}</span></div>
        <div className="fx-score-display"><strong>{record?.squadStrength == null ? '—' : score(record.squadStrength)}</strong><span>/ 10</span><small>Original rating is locked after successful exit.</small></div>
        <div className="fx-categories">{CATEGORY_LABELS.map(([key, label, weight]) => <div className="fx-category" key={key}><div><span>{label}<small>{weight}%</small></span><b>{record?.categoryScores ? `${score(record.categoryScores[key])}/10` : '—'}</b></div><div className="fx-meter"><i style={{ width: `${Math.max(0, Math.min(100, Number(record?.categoryScores?.[key] || 0) * 10))}%` }}/></div></div>)}</div>
        <div className="fx-rating-foot"><Users size={14}/>{record?.squadSize || 0} players in the frozen squad snapshot</div>
        {isHost && record?.status === 'EXIT_PENDING' && <button type="button" className="fx-secondary" disabled={Boolean(busy)} onClick={() => retry(record)}><RotateCcw size={15}/>{busy === `retry-${record.teamName}` ? 'QUEUING…' : 'RETRY ANALYSIS'}</button>}
      </section>

      <section className="fx-card fx-recommend-card">
        <div className="fx-section-heading"><div><span>AI RECOMMENDATION</span><h3>{locked ? 'Final Playing XI' : 'Strongest Playing XI'}</h3></div>{ai && <span className="fx-mini-score">{score(ai.rating)}<small>/10</small></span>}</div>
        {displayedXI.length ? <div className="fx-xi-list">{displayedXI.map((selection, index) => {
          const player = roster.find(item => item.playerId === selection.playerId) || byId.get(selection.playerId);
          return <div className="fx-xi-row" key={selection.playerId}><span>{String(index + 1).padStart(2, '0')}</span><b>{player?.name || selection.name || 'Unresolved player'}</b><small>{categoryLabel(player)} · {player?.country || 'Nationality needs verification'}</small>{isKeeper(player) && <em>WK</em>}</div>;
        })}</div> : <div className="fx-pending"><Sparkles size={19}/><span>{record?.status === 'EXIT_PENDING' ? 'Analysis is pending. The rating will publish only after backend validation.' : 'No completed recommendation yet.'}</span></div>}
        {ai && <p className="fx-ai-notes">{ai.notes}</p>}
        <div className="fx-impact-summary"><span>{locked ? 'FINAL IMPACT PLAYER' : 'RECOMMENDED IMPACT PLAYER'}</span><b>{displayedImpact?.name || '—'}</b><small>{displayedImpact ? 'Separate eligible squad member' : 'Available after analysis completes'}</small></div>
      </section>
    </div>

    <section className="fx-card fx-exit-controls">
      <div className="fx-section-heading"><div><span>EXIT LIFECYCLE</span><h3>Franchise status monitor</h3></div><span>{teams.filter(team => TERMINAL.has(team.status)).length}/{teams.length} complete</span></div>
      <div className="fx-team-status-grid">{teams.map(team => <div className={`fx-team-status ${selectedTeam === team.teamName ? 'is-selected' : ''}`} key={team.teamName}><img src={`/logos/${team.teamName.toLowerCase()}.png`} alt=""/><button type="button" className="fx-team-pick" onClick={() => setSelectedTeam(team.teamName)}><b>{team.teamName}</b><small>{team.squadSize} players · {stateLabel(team.status)}</small></button><span className={`fx-status fx-status-${String(team.status).toLowerCase()}`}>{team.status === 'EXIT_PENDING' ? 'PENDING' : team.status}</span>
        {isHost && !TERMINAL.has(team.status) && team.status !== 'EXIT_PENDING' && <button type="button" onClick={() => beginExit(team, true)} disabled={Boolean(busy)}>Complete</button>}
        {team.teamName === userTeam && team.status === 'ACTIVE' && team.squadSize >= 18 && <button type="button" onClick={() => beginExit(team)} disabled={Boolean(busy)}>Exit</button>}
        {team.status === 'EXIT_PENDING' && (team.teamName === userTeam || isHost) && <button type="button" onClick={() => retry(team)} disabled={Boolean(busy) || (team.nextRetryAt && new Date(team.nextRetryAt) > new Date())}>Retry</button>}
        {isHost && team.locked && <button type="button" onClick={() => reopen(team)} disabled={Boolean(busy)}>Reopen XI</button>}
      </div>)}</div>
      {isHost && <div className="fx-host-tools"><button type="button" className="fx-secondary" onClick={loadAudit}><ShieldCheck size={15}/>{auditOpen ? 'HIDE HOST AUDIT' : 'VIEW HOST AUDIT'}</button></div>}
      {isHost && auditOpen && audit && <div className="fx-audit-list">{audit.exits.map(item => <article key={item.attemptId}><b>{item.teamName} · {item.status}</b><small>Trigger {item.trigger} · {item.attemptCount} analysis attempts</small>{item.audit?.map((entry, index) => <small key={index}>{entry.action} · {new Date(entry.at).toLocaleString()}</small>)}</article>)}</div>}
    </section>

    {isHost && record && (missingCountry || !hasKeeper) && <section className="fx-card fx-verify-card"><div className="fx-section-heading"><div><span>HOST VERIFICATION</span><h3>Complete missing player classifications</h3></div><ShieldCheck size={18}/></div><p>Nationality and wicketkeeper status come from franchise records, never AI guesses. Add a source note; a pending exit gets a new snapshot version after verification.</p>
      {roster.filter(player => !player.country || (!hasKeeper && !player.isWicketkeeper)).map(player => <div className="fx-verify-row" key={player.playerId}><b>{player.name}</b><input aria-label={`${player.name} nationality`} placeholder="Country" value={verify[player.playerId]?.country ?? player.country ?? ''} onChange={event => setVerify(current => ({ ...current, [player.playerId]: { ...current[player.playerId], country: event.target.value } }))}/><label><input type="checkbox" checked={Boolean(verify[player.playerId]?.isWicketkeeper ?? player.isWicketkeeper)} onChange={event => setVerify(current => ({ ...current, [player.playerId]: { ...current[player.playerId], isWicketkeeper: event.target.checked } }))}/> Verified WK</label><input aria-label={`${player.name} verification source`} placeholder="Verification source" value={verify[player.playerId]?.sourceNote || ''} onChange={event => setVerify(current => ({ ...current, [player.playerId]: { ...current[player.playerId], sourceNote: event.target.value } }))}/><button type="button" onClick={() => verifyPlayer(record, player)} disabled={Boolean(busy)}>Save verification</button></div>)}
    </section>}

    {isOwner && own && TERMINAL.has(own.status) && <section className="fx-card fx-custom-card">
      <div className="fx-section-heading"><div><span>MANAGER WORKSPACE</span><h3>Custom Playing XI</h3></div>{ownLocked ? <span className="fx-status is-locked"><LockKeyhole size={13}/> LOCKED · V{own.lockedVersion}</span> : <span className="fx-status">{draft.playingXI.length}/11 selected</span>}</div>
      <p>Choose your exact combination and use <b>Analyse My XI</b> when ready. Draft edits do not trigger AI or change the public Squad Strength.</p>
      <div className="fx-custom-layout">
        <div className="fx-player-picker">{ownRoster.map(player => {
          const active = draft.playingXI.includes(player.playerId);
          return <button type="button" key={player.playerId} className={active ? 'is-picked' : ''} onClick={() => !ownLocked && togglePlayer(player.playerId)} disabled={ownLocked || (!active && draft.playingXI.length >= 11)}>
            <span className="fx-player-check">{active ? <Check size={13}/> : '+'}</span><span><b>{player.name}</b><small>{categoryLabel(player)} · {player.country || 'Nationality unverified'}</small></span><em className={player.isOverseas ? 'is-overseas' : ''}>{player.isOverseas == null ? '?' : player.isOverseas ? 'OVERSEAS' : 'INDIAN'}</em>
          </button>;
        })}</div>
        <div className="fx-custom-side"><div className="fx-selection-count"><strong>{ownLocked ? own.finalXI?.playingXI?.length || 0 : draft.playingXI.length}</strong><span>/ 11 PLAYING XI</span><small>{selectedOverseas}/4 overseas players in the draft</small></div>
          {!ownLocked && <div className="fx-impact-form"><label>Impact Player<select value={draft.impactPlayerId} onChange={event => setDraft(current => ({ ...current, impactPlayerId: event.target.value }))}><option value="">Select a separate player</option>{ownRoster.filter(player => !draft.playingXI.includes(player.playerId)).map(player => <option key={player.playerId} value={player.playerId}>{player.name} · {player.country || 'N/A'}</option>)}</select></label><label>Replaces<select value={draft.impactReplacesPlayerId} onChange={event => setDraft(current => ({ ...current, impactReplacesPlayerId: event.target.value }))}><option value="">Select XI player</option>{draft.playingXI.map(id => <option key={id} value={id}>{ownRoster.find(player => player.playerId === id)?.name || id}</option>)}</select></label></div>}
          {ownLocked && <div className="fx-impact-form"><label>Independent Impact Player<select value={draft.impactPlayerId || own.finalXI?.impactPlayerId || ''} onChange={event => setDraft(current => ({ ...current, impactPlayerId: event.target.value }))}><option value="">Select a separate player</option>{ownRoster.filter(player => !(own.finalXI?.playingXI || []).some(item => item.playerId === player.playerId)).map(player => <option key={player.playerId} value={player.playerId}>{player.name}</option>)}</select></label><label>Replaces<select value={draft.impactReplacesPlayerId} onChange={event => setDraft(current => ({ ...current, impactReplacesPlayerId: event.target.value }))}><option value="">Select XI player</option>{(own.finalXI?.playingXI || []).map(player => <option key={player.playerId} value={player.playerId}>{player.name}</option>)}</select></label><button type="button" className="fx-secondary" onClick={updateLockedImpact} disabled={Boolean(busy)}>Save Impact change</button><button type="button" className="fx-primary" onClick={analyseLockedImpact} disabled={Boolean(busy) || !draft.impactPlayerId || !draft.impactReplacesPlayerId}><Sparkles size={15}/> Analyse locked Impact</button></div>}
          {!ownLocked && <div className="fx-custom-actions"><button type="button" className="fx-secondary" disabled={Boolean(busy)} onClick={() => action('save-draft', saveDraft, 'Custom XI draft saved.')}>SAVE DRAFT</button><button type="button" className="fx-primary" disabled={Boolean(busy) || !readyToAnalyse} onClick={analyseDraft}><Sparkles size={15}/>{busy === 'analyse' ? 'ANALYSING…' : 'ANALYSE MY XI'}</button>{hasAnalysis && <button type="button" className="fx-secondary" disabled={Boolean(busy)} onClick={lockFinal}><LockKeyhole size={15}/> LOCK FINAL XI</button>}</div>}
          {custom && <div className="fx-comparison"><div><span>ORIGINAL AI XI</span><strong>{score(own.squadStrength)}/10</strong><small>{(own.aiRecommendation?.playingXI || []).length} selected</small></div><div><span>CUSTOM XI</span><strong>{custom.rating == null ? 'Not analysed' : `${score(custom.rating)}/10`}</strong><small>{custom.playingXI?.length || 0} selected</small></div></div>}
        </div>
      </div>
      {isHost && ownLocked && <button type="button" className="fx-secondary" onClick={() => reopen(own)} disabled={Boolean(busy)}><RotateCcw size={15}/> REOPEN MY TEAM XI</button>}
    </section>}

    {!isOwner && record?.customLineup && <section className="fx-card fx-custom-public"><div className="fx-section-heading"><div><span>PUBLIC SELECTION</span><h3>{record.teamName} custom XI</h3></div><span className="fx-mini-score">{record.customLineup.rating == null ? '—' : score(record.customLineup.rating)}<small>/10</small></span></div><div className="fx-public-xi">{record.customLineup.playingXI.map((player, index) => <span key={player.playerId}>{String(index + 1).padStart(2, '0')} · {player.name || 'Player'}</span>)}</div><p>Impact: {record.customLineup.impactPlayer?.name || 'Not selected'}</p></section>}
  </section>;
}
