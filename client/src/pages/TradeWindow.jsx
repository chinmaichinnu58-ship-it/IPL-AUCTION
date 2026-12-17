import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft, Home, LoaderCircle, RefreshCw, Scale, ShieldCheck,
  ArrowLeftRight, Users, Wallet, Sparkles
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import TradeCentre from '../components/TradeCentre';
import useRoomSocket from '../hooks/useRoomSocket';
import './TradeWindow.css';

const TEAM_ACCENTS = {
  RCB: '#e31837',
  MI: '#0878d1',
  CSK: '#f5c400',
  KKR: '#8b5cf6',
  GT: '#48b8e8',
  RR: '#ec4899',
  SRH: '#f47721',
  LSG: '#00a9bd',
  PBKS: '#d71920',
  DC: '#3b82f6',
};

export default function TradeWindow({ roomCode, userTeam, isHost = false }) {
  const socket = useRoomSocket(roomCode, userTeam, isHost);
  const [teams, setTeams] = useState([]);
  const [windowOpen, setWindowOpen] = useState(true);
  const [allowCash, setAllowCash] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const accent = TEAM_ACCENTS[String(userTeam || '').toUpperCase()] || '#d9ad55';

  const loadTeams = useCallback(async () => {
    try {
      const { data } = await api.get(`/teams/${encodeURIComponent(roomCode)}`);
      setTeams(Array.isArray(data) ? data : data.teams || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load team squads.');
    } finally {
      setLoading(false);
    }
  }, [roomCode]);

  useEffect(() => {
    const request = window.setTimeout(() => { void loadTeams(); }, 0);
    return () => window.clearTimeout(request);
  }, [loadTeams]);

  const toggleWindow = async (nextOpen) => {
    setBusy(true);
    setError('');
    try {
      const { data } = await api.patch('/trades/window', {
        roomId: roomCode,
        open: nextOpen,
        allowCashTrades: allowCash,
      });
      setWindowOpen(Boolean(data.tradeWindowOpen));
      setAllowCash(Boolean(data.allowCashTrades));
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not update trade settings.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    api.get(`/trades/settings/${encodeURIComponent(roomCode)}`)
      .then(({ data }) => {
        setWindowOpen(Boolean(data.tradeWindowOpen));
        setAllowCash(Boolean(data.allowCashTrades));
      })
      .catch(requestError => setError(requestError.response?.data?.message || 'Could not load trade market settings.'));
  }, [roomCode]);

  useEffect(() => {
    const syncSettings = payload => {
      if (String(payload?.roomId || '').toUpperCase() !== String(roomCode || '').toUpperCase()) return;
      setWindowOpen(Boolean(payload.tradeWindowOpen));
      setAllowCash(Boolean(payload.allowCashTrades));
    };
    socket.on('tradeSettingsUpdated', syncSettings);
    return () => socket.off('tradeSettingsUpdated', syncSettings);
  }, [roomCode, socket]);

  if (loading) {
    return (
      <main className="trade-window-page" style={{ '--trade-accent': accent }}>
        <div className="trade-window-state trade-loading-state">
          <LoaderCircle className="animate-spin" />
          <strong>Opening the transfer market</strong>
          <span>Loading franchise squads and trade details…</span>
        </div>
      </main>
    );
  }

  return (
    <main className="trade-window-page" style={{ '--trade-accent': accent }}>
      <div className="trade-page-glow trade-page-glow-one" />
      <div className="trade-page-glow trade-page-glow-two" />

      <header className="trade-window-header">
        <div className="trade-heading-main">
          <div className="trade-nav-buttons-row">
            <Link className="trade-back-link" to="/">
              <Home size={15} /> HOME
            </Link>
            <span className="trade-nav-divider">/</span>
            <Link className="trade-back-link" to={`/auction/${roomCode}`}>
              <ArrowLeft size={15} /> BACK TO AUCTION
            </Link>
          </div>
          <span className="trade-window-kicker">
            <span className="trade-kicker-line" /> IPL AUCTION <span>/</span> TRANSFER MARKET
          </span>
          <h1>THE <em>TRADE</em> ROOM</h1>
          <p>Make the move. Reshape your squad. Every accepted deal is verified by the room server.</p>
          <div className="trade-heading-tags">
            <span><Scale size={13} /> FRANCHISE EXCHANGE</span>
            <span><Users size={13} /> {teams.length || 10} TEAMS IN THE MARKET</span>
            <span><Sparkles size={13} /> ROOM <b>{roomCode}</b></span>
          </div>
        </div>

        <div className={`trade-open-state ${windowOpen ? 'is-open' : ''}`}>
          <i />
          <span>{windowOpen ? 'MARKET LIVE' : 'MARKET CLOSED'}</span>
          <small>{windowOpen ? 'TRADES CAN BE PROPOSED' : 'WAITING FOR HOST'}</small>
        </div>
      </header>

      <section className="trade-market-controls">
        <div className="trade-settings-intro">
          <span className="trade-settings-icon"><ShieldCheck size={19} /></span>
          <div>
            <strong>Market control centre</strong>
            <small>Squad limits, player ownership and purse balances are checked before a deal is applied.</small>
          </div>
        </div>

        <div className="trade-controls-right">
          {isHost && (
            <div className="trade-market-actions">
              <label className="cash-toggle">
                <input
                  type="checkbox"
                  checked={allowCash}
                  onChange={e => setAllowCash(e.target.checked)}
                />
                <span className="cash-toggle-track" />
                <span>Cash adjustments</span>
              </label>
              <button
                className={`trade-window-toggle ${windowOpen ? 'is-close' : 'is-open'}`}
                disabled={busy}
                onClick={() => toggleWindow(!windowOpen)}
              >
                {busy
                  ? <LoaderCircle className="animate-spin" size={15} />
                  : <ShieldCheck size={15} />}
                {windowOpen ? 'CLOSE MARKET' : 'OPEN MARKET'}
              </button>
            </div>
          )}
          <button className="trade-refresh" onClick={loadTeams} aria-label="Refresh teams" title="Refresh squads">
            <RefreshCw size={16} />
          </button>
        </div>
      </section>

      {error && <p className="trade-window-error" role="alert">{error}</p>}

      <section className="trade-market-shell">
        <div className="trade-shell-topline">
          <div><span className="trade-shell-live-dot" /> LIVE TRANSFER MARKET</div>
          <span><ArrowLeftRight size={13} /> PLAYER EXCHANGES</span>
        </div>
        {windowOpen ? (
          <TradeCentre
            open
            onClose={() => navigate(`/auction/${roomCode}`)}
            roomId={roomCode}
            teamName={userTeam}
            teams={teams}
            playerRecordsByName={{}}
            allowCashTrades={allowCash}
          />
        ) : (
          <div className="trade-window-state trade-closed-state">
            <span className="trade-closed-icon"><Scale size={27} /></span>
            <strong>The transfer market is on hold</strong>
            <span>The host has closed trading for this room. Check back when the window reopens.</span>
            {isHost && (
              <button className="trade-window-toggle is-open" disabled={busy} onClick={() => toggleWindow(true)}>
                {busy ? <LoaderCircle className="animate-spin" size={15} /> : <ShieldCheck size={15} />}
                REOPEN MARKET
              </button>
            )}
          </div>
        )}
      </section>

      <footer className="trade-page-footer">
        <span><Wallet size={13} /> FAIR PLAY. SMART DEALS. STRONGER SQUADS.</span>
        <span>IPL AUCTION SIMULATOR <b>•</b> {roomCode}</span>
      </footer>
    </main>
  );
}
