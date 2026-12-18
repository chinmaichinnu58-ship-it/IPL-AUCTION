import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../services/api';
import socket from '../services/socket';
import PlayerPortrait from './PlayerPortrait';
import './TradeCentre.css';

const TEAM_THEMES = {
  RCB: { primary: "#E11D48", short: "Bangalore", name: "Royal Challengers Bengaluru", logo: "/logos/rcb.png" },
  MI: { primary: "#005DA0", short: "Mumbai", name: "Mumbai Indians", logo: "/logos/mi.png" },
  CSK: { primary: "#F59E0B", short: "Chennai", name: "Chennai Super Kings", logo: "/logos/csk.png" },
  KKR: { primary: "#6D28D9", short: "Kolkata", name: "Kolkata Knight Riders", logo: "/logos/kkr.png" },
  GT: { primary: "#0284C7", short: "Gujarat", name: "Gujarat Titans", logo: "/logos/gt.png" },
  RR: { primary: "#DB2777", short: "Rajasthan", name: "Rajasthan Royals", logo: "/logos/rr.png" },
  SRH: { primary: "#EA580C", short: "Hyderabad", name: "Sunrisers Hyderabad", logo: "/logos/srh.png" },
  LSG: { primary: "#06B6D4", short: "Lucknow", name: "Lucknow Super Giants", logo: "/logos/lsg.png" },
  PBKS: { primary: "#DC2626", short: "Punjab", name: "Punjab Kings", logo: "/logos/pbks.png" },
  DC: { primary: "#2563EB", short: "Delhi", name: "Delhi Capitals", logo: "/logos/dc.png" }
};

const REMOTE_LOGOS = {
  CSK: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313421.logo.png',
  DC: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313422.logo.png',
  GT: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/334700/334707.png',
  KKR: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313419.logo.png',
  LSG: 'https://images.seeklogo.com/logo-png/46/1/lucknow-super-giants-logo-png_seeklogo-465449.png',
  MI: 'https://upload.wikimedia.org/wikipedia/en/thumb/c/cd/Mumbai_Indians_Logo.svg/500px-Mumbai_Indians_Logo.svg.png',
  PBKS: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/317000/317003.png',
  RCB: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313418.logo.png',
  RR: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313423.logo.png',
  SRH: 'https://upload.wikimedia.org/wikipedia/en/thumb/5/51/Sunrisers_Hyderabad_Logo.svg/500px-Sunrisers_Hyderabad_Logo.svg.png'
};

const playerName = p => p?.playerName || p?.name || '';
const playerId = p => String(p?.playerId || p?._id || '');
const listPlayers = t => Array.isArray(t?.squad) ? t.squad.map(playerName).filter(Boolean) : [];
const getSquadObjects = t => Array.isArray(t?.squad) ? t.squad.filter(p => playerName(p)) : [];
const playersOf = t => Array.isArray(t?.offeredPlayers) ? t.offeredPlayers : (t?.offeredPlayer ? [t.offeredPlayer] : []);
const playersRequested = t => Array.isArray(t?.requestedPlayers) ? t.requestedPlayers : (t?.requestedPlayer ? [t.requestedPlayer] : []);
const formatCash = rupees => `₹${(Number(rupees || 0) / 10000000).toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`;

export default function TradeCentre({ open, onClose, roomId, teamName, teams = [], playerRecordsByName = {}, allowCashTrades = false }) {
  const [targetTeam, setTargetTeam] = useState('');
  const [offeredPlayers, setOfferedPlayers] = useState([]);
  const [requestedPlayers, setRequestedPlayers] = useState([]);
  const [cashCrore, setCashCrore] = useState('0');
  const [trades, setTrades] = useState([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [inboxFilter, setInboxFilter] = useState('ALL');
  const [searchOwn, setSearchOwn] = useState('');
  const [searchTarget, setSearchTarget] = useState('');
  const [roleOwn, setRoleOwn] = useState('ALL');
  const [roleTarget, setRoleTarget] = useState('ALL');

  const ownTeam = teams.find(t => t.teamName === teamName);
  const otherTeam = teams.find(t => t.teamName === targetTeam);
  const ownPlayers = useMemo(() => listPlayers(ownTeam), [ownTeam]);
  const targetPlayers = useMemo(() => listPlayers(otherTeam), [otherTeam]);
  const ownSquadObjects = useMemo(() => getSquadObjects(ownTeam), [ownTeam]);
  const targetSquadObjects = useMemo(() => getSquadObjects(otherTeam), [otherTeam]);

  const labels = useMemo(() => new Map(teams.flatMap(team => (team.squad || []).map(player => [playerId(player), playerName(player)]))), [teams]);
  const label = id => labels.get(id) || id;
  const loadTrades = useCallback(async () => {
    if (!roomId || !teamName) return;
    try {
      const { data } = await api.get(`/trades/${encodeURIComponent(roomId)}/${encodeURIComponent(teamName)}`);
      setTrades(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e.response?.data?.message || 'Could not load trade requests.');
    }
  }, [roomId, teamName]);

  useEffect(() => {
    if (open) {
      setError('');
      setNotice('');
      loadTrades();
    }
  }, [open, loadTrades]);

  useEffect(() => {
    if (!open) return undefined;
    const refresh = payload => {
      if (!payload?.roomId || payload.roomId === roomId) loadTrades();
    };
    socket.on('tradeUpdated', refresh);
    socket.on('tradeNotification', refresh);
    return () => {
      socket.off('tradeUpdated', refresh);
      socket.off('tradeNotification', refresh);
    };
  }, [open, roomId, loadTrades]);

  const togglePlayer = (name, selected, setter) =>
    setter(current =>
      current.includes(name)
        ? current.filter(p => p !== name)
        : current.length < 3
          ? [...current, name]
          : current
    );

  const propose = async e => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const cashNumber = Number(cashCrore || 0);
      if (!allowCashTrades && cashNumber > 0) throw new Error('Cash adjustments are disabled for this room.');
      if (!Number.isFinite(cashNumber) || cashNumber < 0 || cashNumber > 125) {
        throw new Error('Enter a valid cash offer between ₹0 and ₹125 crore.');
      }
      if (!offeredPlayers.length && !requestedPlayers.length && cashNumber === 0) {
        throw new Error('Add at least one player or enter a cash amount.');
      }
      const dealSummary = `${teamName} sends ${offeredPlayers.length ? offeredPlayers.map(label).join(', ') : 'no players'}${cashNumber > 0 ? ` plus ₹${cashNumber} Cr` : ''}; ${targetTeam || 'the partner franchise'} sends ${requestedPlayers.length ? requestedPlayers.map(label).join(', ') : 'no players'}.`;
      if (!window.confirm(`Send this trade proposal?\n\n${dealSummary}\n\nThe other manager must accept, and the server will validate the trade before applying it.`)) return;
      const { data } = await api.post('/trades/propose', {
        roomId,
        fromTeam: teamName,
        toTeam: targetTeam,
        offeredPlayers,
        requestedPlayers,
        cashFromSender: Math.round(cashNumber * 10000000)
      });
      setNotice(data.message || 'Trade proposal sent successfully!');
      setOfferedPlayers([]);
      setRequestedPlayers([]);
      setCashCrore('0');
      await loadTrades();
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Could not send trade proposal.');
    } finally {
      setBusy(false);
    }
  };

  const respond = async (trade, action) => {
    const verb = action === 'accept' ? 'accept and execute' : 'reject';
    if (!window.confirm(`Confirm you want to ${verb} the trade between ${trade.fromTeam} and ${trade.toTeam}? The server will validate the final squad and purse changes.`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.post(`/trades/${trade._id}/respond`, { roomId, teamName, action });
      setNotice(data.message || 'Trade updated.');
      await loadTrades();
    } catch (e) {
      setError(e.response?.data?.message || 'Could not process this trade.');
    } finally {
      setBusy(false);
    }
  };

  const cancel = async trade => {
    if (!window.confirm(`Cancel the pending proposal to ${trade.toTeam}?`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { data } = await api.delete(`/trades/${trade._id}`, { data: { roomId } });
      setNotice(data.message || 'Trade proposal cancelled.');
      await loadTrades();
    } catch (e) { setError(e.response?.data?.message || 'Could not cancel this trade proposal.'); }
    finally { setBusy(false); }
  };

  if (!open) return null;

  const incoming = trades.filter(t => t.toTeam === teamName && t.status === 'pending');
  const outgoing = trades.filter(t => t.fromTeam === teamName);
  const history = trades.filter(t => t.status !== 'pending');

  const ownTheme = TEAM_THEMES[teamName] || { primary: '#F97316', name: teamName };
  const targetTheme = TEAM_THEMES[targetTeam] || { primary: '#38BDF8', name: targetTeam || 'Select Partner' };
  const ownPurseCr = ((Number(ownTeam?.purse ?? (ownTeam?.edition === "2026-mini" ? 1250000000 : 1200000000))) / 10000000).toFixed(2);
  const targetPurseCr = otherTeam ? ((Number(otherTeam?.purse ?? (otherTeam?.edition === "2026-mini" ? 1250000000 : 1200000000))) / 10000000).toFixed(2) : null;

  const filteredOwnSquad = ownSquadObjects.filter(p => {
    const nm = playerName(p);
    const matchesSearch = !searchOwn.trim() || nm.toLowerCase().includes(searchOwn.trim().toLowerCase()) || String(p?.role || '').toLowerCase().includes(searchOwn.trim().toLowerCase());
    return matchesSearch && (roleOwn === 'ALL' || String(p?.role || '').toLowerCase().includes(roleOwn.toLowerCase()));
  });

  const filteredTargetSquad = targetSquadObjects.filter(p => {
    const nm = playerName(p);
    const matchesSearch = !searchTarget.trim() || nm.toLowerCase().includes(searchTarget.trim().toLowerCase()) || String(p?.role || '').toLowerCase().includes(searchTarget.trim().toLowerCase());
    return matchesSearch && (roleTarget === 'ALL' || String(p?.role || '').toLowerCase().includes(roleTarget.toLowerCase()));
  });

  const renderInteractivePlayerCard = (playerObj, isSelected, isDisabled, onToggle, accentColor, keyPrefix) => {
    const pName = playerName(playerObj);
    const enriched = playerRecordsByName[String(pName).trim().toLowerCase()] || playerObj;
    const priceCr = playerObj?.price ? (Number(playerObj.price) / 10000000).toFixed(2) : null;
    const role = playerObj?.role || enriched?.role || "Player";
    const isOS = typeof playerObj?.isOverseas === "boolean" ? playerObj.isOverseas : Boolean(playerObj?.country && playerObj.country.toLowerCase() !== "india");

    return (
      <div
        key={`${keyPrefix}-${playerId(playerObj)}`}
        role="button"
        tabIndex={0}
        onClick={() => !isDisabled && onToggle()}
        onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !isDisabled) { e.preventDefault(); onToggle(); } }}
        className={`tc-interactive-player-card ${isSelected ? 'selected' : ''} ${isDisabled ? 'disabled' : ''}`}
        style={{ '--card-accent': accentColor }}
      >
        <div className="tc-player-avatar-wrap" style={{ borderColor: isSelected ? accentColor : 'rgba(255,255,255,0.14)' }}>
          <PlayerPortrait name={pName} player={enriched} />
          {isOS && <span className="tc-os-pip" title="Overseas Player">✈️</span>}
        </div>
        <div className="tc-player-card-info">
          <div className="tc-player-card-name">{pName}</div>
          <div className="tc-player-card-sub">
            <span className="tc-role-chip">{role}</span>
            {priceCr && <span className="tc-price-chip">₹{priceCr}Cr</span>}
          </div>
        </div>
        <div className={`tc-select-check ${isSelected ? 'checked' : ''}`}>
          {isSelected ? '✓' : '+'}
        </div>
      </div>
    );
  };

  const renderOfferPlayers = names => names.length ? <div className="tc-offer-players">{names.map((name, index) => <span className="tc-offer-player" key={`${name}-${index}`}><PlayerPortrait name={name}/>{label(name)}</span>)}</div> : <strong>No players</strong>;

  return (
    <div className="trade-backdrop trade-fullscreen-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="trade-panel trade-fullscreen-panel" role="dialog" aria-modal="true" aria-labelledby="trade-title">
        {/* STICKY BROADCAST TOP HEADER */}
        <header className="trade-header">
          <div className="trade-header-left">
            <div className="trade-brand-orb" style={{ background: ownTheme.primary }}>
              {ownTheme.logo ? (
                <img
                  src={ownTheme.logo}
                  alt={teamName}
                  onError={e => {
                    const c = (teamName || "").toUpperCase();
                    if (REMOTE_LOGOS[c] && e.currentTarget.src !== REMOTE_LOGOS[c]) {
                      e.currentTarget.src = REMOTE_LOGOS[c];
                    } else {
                      e.currentTarget.style.display = 'none';
                    }
                  }}
                />
              ) : <span>{teamName}</span>}
            </div>
            <div>
              <div className="trade-eyebrow-row">
                <span className="trade-eyebrow">OFFICIAL IPL FRANCHISE TRADING FLOOR</span>
                <span className="trade-live-pill"><i /> LIVE WINDOW OPEN</span>
                <span className="trade-room-pill">ROOM {roomId}</span>
              </div>
              <h2 id="trade-title">Franchise Trade Command Centre</h2>
                <p>Build a player exchange, review the balance and send it to the other franchise.</p>
            </div>
          </div>

          <div className="trade-header-right">
            <div className="trade-own-metrics">
              <div className="trade-metric-chip">
                <small>YOUR FRANCHISE</small>
                <strong style={{ color: ownTheme.primary }}>{ownTheme.name || teamName}</strong>
              </div>
              <div className="trade-metric-chip">
                <small>AVAILABLE PURSE</small>
                <strong className="text-emerald">₹{ownPurseCr} Cr</strong>
              </div>
              <div className="trade-metric-chip">
                <small>SQUAD SIZE</small>
                <strong>{ownPlayers.length}/25</strong>
              </div>
            </div>
            <button type="button" className="trade-close" onClick={onClose} aria-label="Close trade centre">
              <span>✕</span> <small>ESC</small>
            </button>
          </div>
        </header>

        {/* NOTICES / ALERTS */}
        {(notice || error) && (
          <div className="trade-alerts-bar">
            {notice && <div className="trade-notice"><span>✓</span> {notice}</div>}
            {error && <div className="trade-error"><span>⚠</span> {error}</div>}
          </div>
        )}

        {/* MAIN FULL-SCREEN TWO-COLUMN INTERACTIVE WORKSPACE */}
        <div className="trade-layout">
          {/* LEFT WORKSPACE: INTERACTIVE DEAL ARCHITECT */}
          <form className="trade-card trade-propose" onSubmit={propose}>
            <div className="trade-card-title">
              <span className="tc-step-badge">01</span>
              <div>
                <h3>Construct Blockbuster Trade Proposal</h3>
                <p>Select a partner franchise below, tap up to 3 players from each squad, and attach optional cash.</p>
              </div>
            </div>

            {/* STEP 1: VISUAL PARTNER FRANCHISE SELECTOR */}
            <div className="tc-section-block">
              <div className="tc-section-head">
                <span className="tc-label">SELECT TRADING PARTNER FRANCHISE</span>
                <select
                  className="tc-fallback-select"
                  value={targetTeam}
                  onChange={e => { setTargetTeam(e.target.value); setRequestedPlayers([]); }}
                  aria-label="Trade with franchise"
                >
                  <option value="">Choose a franchise...</option>
                  {teams.filter(t => t.teamName !== teamName).map(t => (
                    <option key={t._id || t.teamName} value={t.teamName}>{t.teamName} · ₹{((t.purse || 0) / 10000000).toFixed(2)} Cr · {Array.isArray(t.squad) ? t.squad.length : 0} players</option>
                  ))}
                </select>
              </div>
              {otherTeam && <div className="tc-selected-partner">
                <span className="tc-partner-logo" style={{ background: targetTheme.primary }}>
                  <img src={targetTheme.logo} alt="" onError={e => { const c = targetTeam.toUpperCase(); if (REMOTE_LOGOS[c] && e.currentTarget.src !== REMOTE_LOGOS[c]) e.currentTarget.src = REMOTE_LOGOS[c]; else e.currentTarget.style.display = 'none'; }} />
                </span>
                <span><strong>{targetTheme.name || targetTeam}</strong><small>{targetTeam} · ₹{targetPurseCr} Cr available · {targetPlayers.length} players</small></span>
              </div>}
            </div>

            {/* STEP 2: SIDE-BY-SIDE INTERACTIVE SQUAD PICKERS */}
            <div className="tc-dual-squad-pickers">
              {/* YOUR SQUAD OFFER */}
              <div className="trade-player-picker">
                <div className="trade-picker-title">
                  <div>
                    <span className="tc-team-dot" style={{ background: ownTheme.primary }} />
                    <strong>YOU OFFER ({teamName})</strong>
                  </div>
                  <span className="tc-count-pill">{offeredPlayers.length}/3 Selected</span>
                </div>

                {ownSquadObjects.length > 3 && (
                  <div className="tc-picker-filters">
                  <input
                    type="text"
                    className="tc-mini-search"
                    placeholder={`Search ${teamName} squad...`}
                    value={searchOwn}
                    onChange={e => setSearchOwn(e.target.value)}
                  />
                  <select aria-label="Filter your squad by role" value={roleOwn} onChange={e => setRoleOwn(e.target.value)}><option value="ALL">All roles</option><option value="BAT">Batters</option><option value="BOWL">Bowlers</option><option value="ALL-ROUNDER">All-rounders</option><option value="KEEP">Wicketkeepers</option></select>
                  </div>
                )}

                {!ownPlayers.length ? (
                  <div className="trade-empty-box">
                    <span>🏏</span>
                    <p className="trade-muted">Your squad has no signed players yet. You can still propose a cash-only offer!</p>
                  </div>
                ) : (
                  <div className="tc-interactive-player-grid">
                    {filteredOwnSquad.map(pObj => {
                      const pName = playerName(pObj);
                      const isSel = offeredPlayers.includes(playerId(pObj));
                      const isDis = !isSel && offeredPlayers.length >= 3;
                      return renderInteractivePlayerCard(
                        pObj,
                        isSel,
                        isDis,
                        () => togglePlayer(playerId(pObj), offeredPlayers, setOfferedPlayers),
                        ownTheme.primary,
                        'own'
                      );
                    })}
                  </div>
                )}
              </div>

              {/* TARGET SQUAD REQUEST */}
              <div className="trade-player-picker">
                <div className="trade-picker-title">
                  <div>
                    <span className="tc-team-dot" style={{ background: targetTheme.primary }} />
                    <strong>YOU REQUEST ({targetTeam || 'PARTNER'})</strong>
                  </div>
                  <span className="tc-count-pill">{requestedPlayers.length}/3 Selected</span>
                </div>

                {targetTeam && targetSquadObjects.length > 3 && (
                  <div className="tc-picker-filters">
                  <input
                    type="text"
                    className="tc-mini-search"
                    placeholder={`Search ${targetTeam} squad...`}
                    value={searchTarget}
                    onChange={e => setSearchTarget(e.target.value)}
                  />
                  <select aria-label="Filter partner squad by role" value={roleTarget} onChange={e => setRoleTarget(e.target.value)}><option value="ALL">All roles</option><option value="BAT">Batters</option><option value="BOWL">Bowlers</option><option value="ALL-ROUNDER">All-rounders</option><option value="KEEP">Wicketkeepers</option></select>
                  </div>
                )}

                {!targetTeam ? (
                  <div className="trade-empty-box">
                    <span>👆</span>
                    <p className="trade-muted">Select a partner franchise above to inspect and request their players.</p>
                  </div>
                ) : !targetPlayers.length ? (
                  <div className="trade-empty-box">
                    <span>⏳</span>
                    <p className="trade-muted">{targetTeam} has not signed any players yet.</p>
                  </div>
                ) : (
                  <div className="tc-interactive-player-grid">
                    {filteredTargetSquad.map(pObj => {
                      const pName = playerName(pObj);
                      const isSel = requestedPlayers.includes(playerId(pObj));
                      const isDis = !isSel && requestedPlayers.length >= 3;
                      return renderInteractivePlayerCard(
                        pObj,
                        isSel,
                        isDis,
                        () => togglePlayer(playerId(pObj), requestedPlayers, setRequestedPlayers),
                        targetTheme.primary,
                        'target'
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* STEP 3: INTERACTIVE CASH SWEETENER BAR */}
            <div className={`tc-cash-sweetener-box ${!allowCashTrades ? 'is-disabled' : ''}`}>
              <div className="tc-cash-header">
                <div>
                  <span className="tc-label">CASH ADJUSTMENT · ₹ CR</span>
                  <small>{allowCashTrades ? 'Cash adjustments enabled · ' : 'Cash adjustments disabled · '}Available Purse: ₹{ownPurseCr} Cr {targetPurseCr ? `• ${targetTeam} Purse: ₹${targetPurseCr} Cr` : ''}</small>
                </div>
                <div className="tc-cash-quick-chips">
                  {[0, 0.5, 1, 2, 5, 10].map(val => (
                    <button
                      type="button"
                      key={val}
                      onClick={() => setCashCrore(String(val))}
                      className={`tc-cash-chip ${Number(cashCrore) === val ? 'active' : ''}`}
                      disabled={!allowCashTrades && val > 0}
                    >
                      {val === 0 ? '₹0 Cr' : `+₹${val} Cr`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="tc-cash-controls-row">
                <input
                  type="range"
                  min="0"
                  max={Math.min(125, Math.floor(Number(ownPurseCr) || 120))}
                  disabled={!allowCashTrades}
                  step="0.25"
                  value={Math.min(125, Number(cashCrore) || 0)}
                  onChange={e => setCashCrore(e.target.value)}
                  className="tc-cash-slider"
                />
                <div className="tc-cash-number-wrap">
                  <span>₹</span>
                  <input
                    type="number"
                    min="0"
                    max="125"
                    disabled={!allowCashTrades}
                    step="0.05"
                    value={cashCrore}
                    onChange={e => setCashCrore(e.target.value)}
                  />
                  <span>Cr</span>
                </div>
              </div>
            </div>

            {/* STEP 4: LIVE HEAD-TO-HEAD TRADE BALANCE PREVIEW */}
            <div className="trade-deal-preview">
              <div className="tc-preview-side" style={{ borderColor: ownTheme.primary }}>
                <span className="tc-preview-tag" style={{ color: ownTheme.primary }}>{teamName} SENDS</span>
                <strong>
                  {offeredPlayers.length ? offeredPlayers.map(label).join(' + ') : 'No players'}
                  {Number(cashCrore) > 0 ? ` + ${formatCash(Number(cashCrore) * 10000000)}` : ''}
                </strong>
              </div>
              <div className="tc-preview-swap-icon">⇄</div>
              <div className="tc-preview-side" style={{ borderColor: targetTheme.primary }}>
                <span className="tc-preview-tag" style={{ color: targetTheme.primary }}>{targetTeam || 'PARTNER'} SENDS</span>
                <strong>{requestedPlayers.length ? requestedPlayers.map(label).join(' + ') : 'No players'}</strong>
              </div>
            </div>
            <div className="tc-purse-preview"><span>Estimated purse after deal</span><strong>{teamName} ₹{Math.max(0, Number(ownPurseCr) - (Number(cashCrore) || 0)).toFixed(2)} Cr</strong><strong>{targetTeam || 'Partner'} ₹{(Number(targetPurseCr || 0) + (Number(cashCrore) || 0)).toFixed(2)} Cr</strong></div>

            <button
              type="submit"
              className="trade-submit"
              disabled={busy || !targetTeam || (!offeredPlayers.length && !requestedPlayers.length && Number(cashCrore || 0) <= 0)}
            >
              {busy ? 'TRANSMITTING PROPOSAL…' : `SEND OFFICIAL TRADE PROPOSAL TO ${targetTeam || 'FRANCHISE'} ↗`}
            </button>
          </form>

          {/* RIGHT WORKSPACE: LIVE TRADE INBOX, OUTBOX & LEDGER */}
          <div className="trade-card trade-inbox">
            <div className="trade-card-title tc-inbox-header">
              <div className="tc-inbox-title-row">
                <span className="tc-step-badge">02</span>
                <div>
                  <h3>Live Franchise Trade Desk <b>{incoming.length} Pending</b></h3>
                  <p>Instant WebSocket deal synchronization across all managers.</p>
                </div>
              </div>

              <div className="tc-inbox-tabs">
                <button type="button" className={inboxFilter === 'ALL' ? 'active' : ''} onClick={() => setInboxFilter('ALL')}>
                  All ({trades.length})
                </button>
                <button type="button" className={inboxFilter === 'INCOMING' ? 'active' : ''} onClick={() => setInboxFilter('INCOMING')}>
                  Incoming ({incoming.length})
                </button>
                <button type="button" className={inboxFilter === 'SENT' ? 'active' : ''} onClick={() => setInboxFilter('SENT')}>
                  Sent ({outgoing.length})
                </button>
              </div>
            </div>

            <div className="tc-inbox-scroll">
              {(inboxFilter === 'ALL' || inboxFilter === 'INCOMING') && (
                <div className="tc-inbox-section">
                  <div className="trade-subheading">INCOMING PROPOSALS REQUIRING YOUR DECISION ({incoming.length})</div>
                  {!incoming.length ? (
                    <div className="trade-empty">
                      <span>📭</span>
                      <strong>No incoming trade offers right now</strong>
                      <small>When a rival manager proposes a trade to {teamName}, it will pop up here live.</small>
                    </div>
                  ) : (
                    incoming.map(t => {
                      const fromTh = TEAM_THEMES[t.fromTeam] || { primary: '#F97316' };
                      const toTh = TEAM_THEMES[t.toTeam] || { primary: '#10B981' };
                      return (
                        <article className="trade-request" key={t._id}>
                          <div className="trade-request-teams">
                            <span className="tc-team-badge" style={{ background: fromTh.primary }}>{t.fromTeam}</span>
                            <span className="tc-swap-arrow">⇄</span>
                            <span className="tc-team-badge" style={{ background: toTh.primary }}>{t.toTeam}</span>
                            <span className="tc-live-offer-tag">ACTION REQUIRED</span>
                          </div>
                          <div className="trade-swap">
                            <div className="tc-swap-box">
                              <small>YOU GIVE ({t.toTeam})</small>
                              {renderOfferPlayers(playersRequested(t))}
                            </div>
                            <span className="tc-swap-divider">↔</span>
                            <div className="tc-swap-box receive">
                              <small>YOU RECEIVE FROM {t.fromTeam}</small>
                              {renderOfferPlayers(playersOf(t))}
                              {Number(t.cashFromSender) > 0 && <strong>+ {formatCash(t.cashFromSender)}</strong>}
                            </div>
                          </div>
                          <div className="trade-actions">
                            <button type="button" className="tc-accept-btn" disabled={busy} onClick={() => respond(t, 'accept')}>
                              ✓ Accept & Execute Trade
                            </button>
                            <button type="button" className="tc-reject-btn" disabled={busy} onClick={() => respond(t, 'reject')}>
                              ✕ Decline Offer
                            </button>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              )}

              {(inboxFilter === 'ALL' || inboxFilter === 'SENT') && (
                <div className="tc-inbox-section">
                  <div className="trade-subheading">YOUR SENT OFFERS ({outgoing.length})</div>
                  {!outgoing.length ? (
                    <p className="trade-muted">You haven't sent any trade offers yet.</p>
                  ) : (
                    outgoing.slice(0, 15).map(t => (
                      <div className="trade-history-row" key={t._id}>
                        <div className="tc-history-left">
                          <span className="tc-mini-team" style={{ background: TEAM_THEMES[t.toTeam]?.primary || '#475569' }}>
                            TO {t.toTeam}
                          </span>
                          <div>
                            <strong>{playersOf(t).join(' + ') || 'Cash'} ⇄ {playersRequested(t).join(' + ') || 'Cash'}</strong>
                            <small>
                              Partner: {t.toTeam}
                              {Number(t.cashFromSender) > 0 ? ` • You added ${formatCash(t.cashFromSender)}` : ''}
                            </small>
                          </div>
                        </div>
                        <div className="tc-history-actions"><span className={`trade-status trade-status-${t.status}`}>{String(t.status || 'pending').toUpperCase()}</span>{t.status === 'pending' && <button type="button" className="tc-cancel-btn" disabled={busy} onClick={() => cancel(t)}>Cancel</button>}</div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {inboxFilter === 'ALL' && history.filter(t => t.toTeam === teamName).length > 0 && (
                <div className="tc-inbox-section">
                  <div className="trade-subheading">COMPLETED / RESOLVED INCOMING DEALS</div>
                  {history.filter(t => t.toTeam === teamName).slice(0, 12).map(t => (
                    <div className="trade-history-row" key={`history-${t._id}`}>
                      <div className="tc-history-left">
                        <span className="tc-mini-team" style={{ background: TEAM_THEMES[t.fromTeam]?.primary || '#475569' }}>
                          {t.fromTeam}
                        </span>
                        <div>
                          <strong>{playersOf(t).join(' + ') || 'Cash'} ⇄ {playersRequested(t).join(' + ') || 'Cash'}</strong>
                          <small>{t.fromTeam} ↔ {t.toTeam}</small>
                        </div>
                      </div>
                      <span className={`trade-status trade-status-${t.status}`}>{String(t.status).toUpperCase()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <footer className="trade-footer">
          <span>Room <b>{roomId}</b></span>
          <span>•</span>
          <span>Instant Purse & Squad Settlement</span>
          <span>•</span>
          <span>Up to 3 Players + Cash per Deal</span>
        </footer>
      </section>
    </div>
  );
}
