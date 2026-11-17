import { useEffect, useState } from 'react';
import api from '../services/api';
import './SquadIntelligence.css';

export default function SquadIntelligence({ roomCode, userTeam }) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState('');
  useEffect(() => {
    if (!roomCode) return undefined;
    let active = true;
    let busy = false;
    const load = async () => {
      if (busy) return;
      busy = true;
      try {
        const res = await api.get(`/analysis/${encodeURIComponent(roomCode)}`);
        if (active) {
          const team = (res.data.teams || []).find(t => t.teamName === userTeam);
          setReport(team || null); setUpdatedAt(new Date()); setError('');
        }
      } catch (e) {
        if (active) setError(e?.response?.data?.message || 'Analysis is temporarily unavailable.');
      } finally { busy = false; }
    };
    load();
    const timer = setInterval(load, 5000);
    return () => { active = false; clearInterval(timer); };
  }, [roomCode, userTeam]);

  if (error && !report) return <section className="sqi"><header><b>LIVE SQUAD INTELLIGENCE</b><span className="sqi-live">● LIVE</span></header><p className="sqi-muted">{error}</p><p className="sqi-foot">Check that the analysis endpoint is connected in the backend.</p></section>;
  if (!report) return <section className="sqi"><header><b>LIVE SQUAD INTELLIGENCE</b><span className="sqi-live">● LIVE</span></header><p className="sqi-muted">Analysing squad roles…</p></section>;

  return <section className="sqi">
    <header><b>LIVE SQUAD INTELLIGENCE</b><span className="sqi-live">● LIVE</span></header>
    <div className="sqi-score-row"><div><small>SQUAD BALANCE</small><strong>{report.overallBalance}<em>/100</em></strong></div><div className="sqi-label">{report.label}</div></div>
    <div className="sqi-bar"><span style={{ width: `${report.overallBalance}%` }} /></div>
    {report.globalRating && <div className="sqi-global"><div><small>GLOBAL RATED SQUAD</small><strong>{report.globalRating.overallFranchiseRating ?? '—'}<em>/100</em></strong></div><div><small>BEST XI</small><b>{report.globalRating.playingXIStrength ?? '—'}</b></div><div><small>DEPTH</small><b>{report.globalRating.squadDepth ?? '—'}</b></div></div>}
    <div className="sqi-metrics"><div><small>SQUAD</small><b>{report.squadSize}/25</b></div><div><small>PURSE</small><b>₹{report.purseCr} Cr</b></div><div><small>OVERSEAS</small><b>{report.overseasCount}/8</b></div></div>
    <div className="sqi-role-grid">
      {report.dimensions.map(d => <div className="sqi-role" key={d.key}><div><b>{d.key}</b><strong>{d.score}</strong></div><small>{d.detail}</small><div className="sqi-mini-bar"><span style={{ width: `${d.score}%` }} /></div></div>)}
    </div>
    {!!report.strengths?.length && <div className="sqi-list"><h4>WHAT'S WORKING</h4>{report.strengths.map((x,i)=><p key={i}><span>✓</span>{x}</p>)}</div>}
    {!!report.needs?.length && <div className="sqi-list needs"><h4>NEXT TARGETS / GAPS</h4>{report.needs.map((x,i)=><p key={i}><span>↗</span>{x}</p>)}</div>}
    <div className="sqi-foot">Coverage confidence: {report.confidence}. Stats matched: {report.evidence.playerStatsMatched}/{report.evidence.squadPlayers}. Global squad ratings use cached verified IPL T20 coverage, strongest eligible XI and rated depth; they are not price advice or win predictions.</div>
    {updatedAt && <div className="sqi-updated">Auto-refreshes every 5 seconds · Updated {updatedAt.toLocaleTimeString()}</div>}
  </section>;
}
