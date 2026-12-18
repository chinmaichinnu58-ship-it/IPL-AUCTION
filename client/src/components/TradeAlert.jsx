import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, ArrowLeftRight, X, ExternalLink } from 'lucide-react';
import api from '../services/api';
import socket from '../services/socket';
import './TradeAlert.css';

const upper = value => String(value || '').trim().toUpperCase();
const storageKey = (roomId, teamName) => `ipl_trade_alert_seen_${upper(roomId)}_${upper(teamName)}`;

function readSeen(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return new Set(Array.isArray(value) ? value.map(String) : []);
  } catch {
    return new Set();
  }
}

export default function TradeAlert(props) {
  return <TradeAlertForRoom key={storageKey(props.roomCode, props.teamName)} {...props} />;
}

function TradeAlertForRoom({ roomCode, teamName }) {
  const navigate = useNavigate();
  const roomId = upper(roomCode);
  const team = upper(teamName);
  const key = useMemo(() => storageKey(roomId, team), [roomId, team]);
  const [incoming, setIncoming] = useState([]);
  const [seenIds, setSeenIds] = useState(() => readSeen(key));
  const [panelOpen, setPanelOpen] = useState(false);
  const [toastTrade, setToastTrade] = useState(null);

  const persistSeen = useCallback(next => {
    setSeenIds(next);
    try { localStorage.setItem(key, JSON.stringify([...next].slice(-500))); } catch { /* Storage may be unavailable. */ }
  }, [key]);

  const loadIncoming = useCallback(() => {
    if (!roomId || !team) return;
    return api.get(`/trades/${encodeURIComponent(roomId)}/${encodeURIComponent(team)}`).then(({ data }) => {
      const pending = (Array.isArray(data) ? data : []).filter(trade =>
        upper(trade?.toTeam) === team && String(trade?.status).toLowerCase() === 'pending'
      );
      setIncoming(pending);
    }).catch(error => {
      // The Trade Centre remains available; a temporary alert-fetch failure is non-blocking.
      if (import.meta.env.DEV) console.warn('[TradeAlert] Could not refresh incoming requests:', error?.message);
    });
  }, [roomId, team]);

  useEffect(() => { loadIncoming(); }, [loadIncoming]);

  useEffect(() => {
    if (!roomId || !team) return undefined;

    const onTradeNotification = payload => {
      if (upper(payload?.roomId) !== roomId || upper(payload?.targetTeam) !== team || !payload?.trade) return;
      const trade = payload.trade;
      if (upper(trade.toTeam) !== team || String(trade.status).toLowerCase() !== 'pending') return;
      setIncoming(current => current.some(item => String(item._id) === String(trade._id)) ? current : [trade, ...current]);
      setToastTrade(trade);
    };

    const onTradeUpdated = payload => {
      if (!payload?.roomId || upper(payload.roomId) === roomId) loadIncoming();
    };

    socket.on('tradeNotification', onTradeNotification);
    socket.on('tradeUpdated', onTradeUpdated);
    return () => {
      socket.off('tradeNotification', onTradeNotification);
      socket.off('tradeUpdated', onTradeUpdated);
    };
  }, [roomId, team, loadIncoming]);

  useEffect(() => {
    if (!toastTrade) return undefined;
    const timeout = window.setTimeout(() => setToastTrade(null), 9000);
    return () => window.clearTimeout(timeout);
  }, [toastTrade]);

  const unreadCount = incoming.reduce((count, trade) => count + (seenIds.has(String(trade._id)) ? 0 : 1), 0);

  const openTrade = trade => {
    if (trade?._id) {
      const next = new Set(seenIds);
      next.add(String(trade._id));
      persistSeen(next);
    }
    setToastTrade(null);
    setPanelOpen(false);
    navigate(`/trades/${encodeURIComponent(roomId)}`);
  };

  const markAllRead = () => {
    const next = new Set(seenIds);
    incoming.forEach(trade => next.add(String(trade._id)));
    persistSeen(next);
  };

  if (!roomId || !team) return null;

  return <div className="trade-alert-root">
    {toastTrade && <div className="trade-alert-toast" role="status" aria-live="polite">
      <div className="trade-alert-toast-icon"><ArrowLeftRight size={19}/></div>
      <div className="trade-alert-toast-copy">
        <strong>NEW TRADE REQUEST</strong>
        <span>{upper(toastTrade.fromTeam)} sent your franchise a trade offer.</span>
        <button type="button" onClick={() => openTrade(toastTrade)}>Review request <ExternalLink size={13}/></button>
      </div>
      <button className="trade-alert-close" type="button" aria-label="Dismiss trade alert" onClick={() => setToastTrade(null)}><X size={17}/></button>
    </div>}

    <div className="trade-alert-bell-wrap">
      <button className="trade-alert-bell" type="button" aria-label={`Trade notifications, ${unreadCount} unread`} aria-expanded={panelOpen} onClick={() => setPanelOpen(value => !value)}>
        <Bell size={19}/>
        {unreadCount > 0 && <span className="trade-alert-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>
      {panelOpen && <section className="trade-alert-panel" aria-label="Trade notifications">
        <header className="trade-alert-panel-head">
          <div><strong>Trade notifications</strong><span>{unreadCount} unread</span></div>
          <button type="button" aria-label="Close notifications" onClick={() => setPanelOpen(false)}><X size={17}/></button>
        </header>
        {incoming.length === 0 ? <p className="trade-alert-empty">No pending incoming trade requests.</p> : <>
          <div className="trade-alert-list">
            {incoming.map(trade => <button className={`trade-alert-item ${seenIds.has(String(trade._id)) ? 'is-read' : 'is-unread'}`} type="button" key={trade._id} onClick={() => openTrade(trade)}>
              <span className="trade-alert-item-icon"><ArrowLeftRight size={16}/></span>
              <span className="trade-alert-item-copy"><strong>{upper(trade.fromTeam)} sent a trade offer</strong><small>{[...(trade.offeredPlayers || []), ...(trade.requestedPlayers || [])].slice(0, 3).join(' • ') || 'Open to review the offer'}</small></span>
              {!seenIds.has(String(trade._id)) && <i aria-label="Unread"/>}
            </button>)}
          </div>
          <footer className="trade-alert-panel-foot"><button type="button" onClick={markAllRead}>Mark all as read</button><button type="button" onClick={() => openTrade(incoming[0])}>Open Trade Centre</button></footer>
        </>}
      </section>}
    </div>
  </div>;
}
