import { useCallback, useEffect, useState } from "react";
import api from "../services/api";
import socket from "../services/socket";
import "./AuctionCompletionDashboard.css";

const stageLabel = stage => ({
  NONE: "Main auction",
  UNSOLD_OPEN: "Unsold completion is live",
  UNSOLD_PAUSED: "Unsold completion is paused",
  UNSOLD_FINISHED: "Completion round finished",
  COMPLETED: "Auction closed"
}[stage] || stage || "Main auction");
const money = value => `₹${(Number(value || 0) / 1e7).toFixed(2)} Cr`;

export default function AuctionCompletionDashboard({ roomCode, isHost, onClose, onRoundOpened }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmAction, setConfirmAction] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await api.get(`/completion/${encodeURIComponent(roomCode)}`);
      setSummary(response.data);
      setError("");
    } catch (err) {
      setError(err.response?.data?.message || "Could not load auction completion status.");
    } finally {
      setLoading(false);
    }
  }, [roomCode]);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const runAction = async action => {
    setBusy(true);
    setError("");
    try {
      const endpoint = {
        open: "open",
        pause: "pause",
        resume: "resume",
        finishRound: "finish-round",
        finishAuction: "finish-auction"
      }[action];
      await api.post(`/completion/${encodeURIComponent(roomCode)}/${endpoint}`);
      setConfirmAction("");
      await refresh();
      if (action === "open") onRoundOpened?.();
    } catch (err) {
      setError(err.response?.data?.message || "That action could not be completed.");
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const stage = summary?.completionStage || "NONE";
  const readyCount = summary?.franchises?.filter(team => team.complete).length || 0;
  const franchiseCount = summary?.franchises?.length || 0;
  const readyPercent = franchiseCount ? Math.round((readyCount / franchiseCount) * 100) : 0;
  const nextAction = !summary ? 'Checking room progress…'
    : summary.canFinishAuction ? 'Every franchise meets the squad rules. The host can finish the auction.'
      : summary.remainingOriginal > 0 ? `${summary.remainingOriginal} main-auction player${summary.remainingOriginal === 1 ? '' : 's'} remain.`
        : summary.unsoldCount > 0 ? 'Open the unsold completion round to continue building squads.'
          : 'Franchises still need eligible squad players before the auction can finish.';
  return (
    <div className="ac-backdrop" role="presentation">
      <section className="ac-dashboard" role="dialog" aria-modal="true" aria-labelledby="ac-title">
        <header className="ac-head">
          <div><span className="ac-eyebrow">{summary?.edition === "2026-mini" ? "2026 MINI AUCTION" : "2025 MEGA AUCTION"}</span><h1 id="ac-title">Auction completion</h1><p>{stageLabel(stage)} · Room {roomCode}</p></div>
          {onClose && <button className="ac-close" type="button" onClick={onClose} aria-label="Close completion dashboard">×</button>}
        </header>
        {error && <div className="ac-error" role="alert">{error}</div>}
        {loading && !summary ? <div className="ac-loading">Loading room status…</div> : summary && <>
          <div className="ac-stats">
            <div><small>Main queue</small><strong>{summary.processedCount}/{summary.originalCount}</strong><span>{summary.remainingOriginal} remaining</span></div>
            <div><small>Unsold pool</small><strong>{summary.unsoldCount}</strong><span>eligible players</span></div>
            <div><small>Franchises ready</small><strong>{summary.franchises.filter(team => team.complete).length}/{summary.franchises.length}</strong><span>18–25 players each</span></div>
          </div>
          <section className="ac-readiness" aria-label="Auction completion readiness">
            <div><span>COMPLETION READINESS</span><strong>{readyCount}/{franchiseCount} franchises eligible</strong><small>{nextAction}</small></div>
            <div className="ac-readiness-meter" aria-hidden="true"><i style={{ width: `${readyPercent}%` }} /></div>
            <b>{readyPercent}%</b>
          </section>

          <div className="ac-team-list">
            <div className="ac-section-title"><div><span>HOST CHECKLIST</span><h2>Franchise squads</h2></div><span>Purse shown in Cr</span></div>
            {summary.franchises.map(team => <div className="ac-team-row" key={team.teamName}>
              <b><i className={team.complete ? 'is-ready-dot' : 'is-short-dot'} />{team.teamName}</b><span className={team.complete ? "is-ready" : "is-short"}>{team.squadSize}/18 minimum</span><span>{money(team.purse)}</span><small>{team.maximumAdditional} places left</small>
            </div>)}
          </div>

          {summary.unsoldPool?.length > 0 && <details className="ac-unsold-list">
            <summary>Unsold player pool <span>{summary.unsoldPool.length} players</span></summary>
            <div>{summary.unsoldPool.map(player => <span key={player.playerId}>{player.name}<small>{player.role || "Player"} · Base {money(player.basePrice)}</small></span>)}</div>
          </details>}

          {isHost ? <div className="ac-actions">
            {stage === "NONE" && summary.auctionStatus === "IN_PROGRESS" && <button type="button" className="ac-secondary" onClick={() => { socket.emit("togglePauseRoom", { roomId: roomCode, pauseState: !summary.isPaused }); window.setTimeout(refresh, 250); }}>{summary.isPaused ? "Resume auction" : "Pause auction to finish early"}</button>}
            {summary.remainingOriginal === 0 && stage !== "UNSOLD_OPEN" && stage !== "UNSOLD_PAUSED" && summary.unsoldCount > 0 && <button type="button" disabled={busy} onClick={() => setConfirmAction("open")}>Open unsold completion</button>}
            {stage === "UNSOLD_OPEN" && <button type="button" disabled={busy} onClick={() => runAction("pause")}>Pause completion round</button>}
            {stage === "UNSOLD_PAUSED" && <button type="button" disabled={busy} onClick={() => runAction("resume")}>Resume completion round</button>}
            {(stage === "UNSOLD_OPEN" || stage === "UNSOLD_PAUSED") && <button className="ac-secondary" type="button" disabled={busy} onClick={() => setConfirmAction("finishRound")}>Finish completion round</button>}
            {stage !== "COMPLETED" && <button className="ac-danger" type="button" disabled={busy || !summary.canFinishAuction} title={!summary.canFinishAuction ? "Every franchise must have between 18 and 25 players." : ""} onClick={() => setConfirmAction("finishAuction")}>Finish auction</button>}
            {!summary.canFinishAuction && <span className="ac-action-note">Finish auction unlocks when every franchise has 18–25 players.</span>}
          </div> : <p className="ac-readonly">Only the authenticated room host can control completion.</p>}
          {stage === "COMPLETED" && <div className="ac-closed">Auction closed. Franchise finalization is in progress.</div>}
        </>}
        {confirmAction && <div className="ac-confirm-backdrop"><section className="ac-confirm" role="alertdialog" aria-modal="true">
          <span className="ac-eyebrow">HOST CONFIRMATION</span>
          <h2>{confirmAction === "open" ? "Open unsold completion?" : confirmAction === "finishRound" ? "Finish this completion round?" : "Finish the auction now?"}</h2>
          <p>{confirmAction === "open" ? `This starts the existing room unsold pool (${summary?.unsoldCount || 0} players) through the normal bidding and sale process.` : confirmAction === "finishRound" ? "The remaining completion queue will close. Any active bid or RTM decision must be resolved first." : `This stops the remaining queue and starts final franchise review for ${summary?.franchises.length || 0} squads. Every franchise currently meets the 18-player minimum.`}</p>
          <div><button type="button" className="ac-secondary" disabled={busy} onClick={() => setConfirmAction("")}>Go back</button><button type="button" disabled={busy} onClick={() => runAction(confirmAction)}>{busy ? "Working…" : "Confirm"}</button></div>
        </section></div>}
      </section>
    </div>
  );
}
