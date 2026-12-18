import { lazy, Suspense, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { BrowserRouter, Link, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeftRight, Gavel, Shield, Swords, Users } from 'lucide-react';
import api from './services/api';
import { getInviteDestination } from './services/roomInvite';
import { applyRoomSession, getRoomSession, saveRoomSession } from './services/roomSession';
import SeasonCaptainAnnouncement from './components/SeasonCaptainAnnouncement';
import TradeAlert from './components/TradeAlert';
import './App.css';

const AuctionPage = lazy(() => import('./pages/AuctionPage'));
const HomePage = lazy(() => import('./pages/HomePage'));
const LobbyEntryPage = lazy(() => import('./pages/LobbyEntryPage'));
const LobbyPage = lazy(() => import('./pages/LobbyPage'));
const RetentionPage = lazy(() => import('./pages/RetentionPage'));
const TeamHQ = lazy(() => import('./pages/TeamHQ'));
const PlayingXIBroadcast = lazy(() => import('./pages/PlayingXIBroadcast'));
const TradeWindow = lazy(() => import('./pages/TradeWindow'));
const AuctionRoom3D = lazy(() => import('./components/AuctionRoom3D'));

function safeRead(key, fallback = '') {
  try { return sessionStorage.getItem(key) || fallback; } catch { return fallback; }
}

function routeFor(screen, roomCode) {
  if (screen === 'home' || !roomCode) return '/';
  const paths = { lobby: 'lobby', retention: 'retention', auction: 'auction', team: 'team', playingXI: 'playing-xi', trades: 'trades' };
  return `/${paths[screen] || 'auction'}/${encodeURIComponent(roomCode)}`;
}

function RoomNav({ roomCode, active }) {
  const encoded = encodeURIComponent(roomCode);
  return (
    <nav className="v2-room-nav" aria-label="Room pages">
      <Link className={active === 'lobby' ? 'is-active' : ''} to={`/lobby/${encoded}`} title="Lobby"><Users size={15} /><span>Lobby</span></Link>
      <Link className={active === 'auction' ? 'is-active' : ''} to={`/auction/${encoded}`} title="Auction"><Gavel size={15} /><span>Auction</span></Link>
      <Link className={active === 'team' ? 'is-active' : ''} to={`/team/${encoded}`} title="Team HQ"><Shield size={15} /><span>Team HQ</span></Link>
      <Link className={active === 'playingXI' ? 'is-active' : ''} to={`/playing-xi/${encoded}`} title="Playing XI"><Swords size={15} /><span>XI</span></Link>
      <Link className={active === 'trades' ? 'is-active' : ''} to={`/trades/${encoded}`} title="Trades"><ArrowLeftRight size={15} /><span>Trades</span></Link>
    </nav>
  );
}

function RoomRoute({ type, userTeam, isHost, setRoomCode, setUserTeam, setIsHost, setScreen }) {
  const { roomId = '' } = useParams();
  const navigate = useNavigate();
  const roomCode = roomId.toUpperCase();
  const persistedSession = getRoomSession(roomCode);
  const sameSession = Boolean(persistedSession) || (safeRead('ipl_room_code').toUpperCase() === roomCode && Boolean(safeRead('ipl_session_token')) && Boolean(safeRead('ipl_user_team')));
  const team = persistedSession?.teamCode || safeRead('ipl_user_team', userTeam);
  const host = Boolean(persistedSession?.isHost) || safeRead('ipl_is_host') === 'true' || isHost;
  const [roomResponse, setRoomResponse] = useState(null);
  const currentResponse = roomResponse?.roomCode === roomCode ? roomResponse : null;
  const inviteRoomMode = currentResponse?.mode || 'checking';
  const roomConfig = currentResponse?.config || null;

  useEffect(() => { setRoomCode(roomCode); }, [roomCode, setRoomCode]);
  useEffect(() => { if (persistedSession) applyRoomSession(persistedSession); }, [persistedSession]);

  useEffect(() => {
    let live = true;
    api.get(`/lobby/${encodeURIComponent(roomCode)}`)
      .then(({ data }) => {
        if (live) {
          setRoomResponse({ roomCode, config: data?.room || null, mode: getInviteDestination(data?.room) });
          try { sessionStorage.setItem('ipl_auction_type', data?.room?.auctionType || 'mega'); } catch { /* Storage may be unavailable. */ }
        }
      })
      .catch(() => { if (live) setRoomResponse({ roomCode, config: null, mode: 'unavailable' }); });
    return () => { live = false; };
  }, [roomCode, type]);

  useEffect(() => {
    if (!sameSession && type === 'lobby' && inviteRoomMode === 'retention') {
      navigate(`/retention/${encodeURIComponent(roomCode)}`, { replace: true });
    }
    if (!sameSession && type === 'lobby' && inviteRoomMode === 'auction') {
      navigate(`/auction/${encodeURIComponent(roomCode)}`, { replace: true });
    }
  }, [inviteRoomMode, navigate, roomCode, sameSession, type]);

  const go = (next) => {
    setScreen(next);
    navigate(routeFor(next, roomCode));
  };

  const onJoined = (joined) => {
    const next = joined?.auctionType === 'mega' && joined?.retentionMode === 'CUSTOM_2024' && !joined?.retentionFinalized
      ? 'retention'
      : 'lobby';
    const roomSession = saveRoomSession({ roomCode, teamCode: joined.teamCode, managerName: joined.managerName, sessionToken: joined.sessionToken || persistedSession?.sessionToken, userType: joined.userType, isHost: joined.isHost });
    applyRoomSession(roomSession);
    setRoomCode(roomCode);
    setUserTeam(joined.teamCode);
    setIsHost(Boolean(joined?.userType === 'HOST' || joined?.isHost));
    setScreen(next);
    navigate(routeFor(next, roomCode), { replace: true });
  };

  if (type === 'lobby' && (inviteRoomMode === 'checking' || (!sameSession && (inviteRoomMode === 'retention' || inviteRoomMode === 'auction')))) {
    return <div className="v2-loading" role="status">Checking room invitation…</div>;
  }
  if (!sameSession) return <LobbyEntryPage roomCode={roomCode} onJoined={onJoined} />;

  let page;
  if (type === 'lobby') page = <LobbyPage roomCode={roomCode} userTeam={team} isHost={host} edition={roomConfig?.edition} stayInActiveRoom={roomConfig?.status === 'IN_PROGRESS'} onGoToRetention={() => go('retention')} onStartAuction={() => go('auction')} />;
  if (type === 'retention') page = <RetentionPage roomCode={roomCode} userTeam={team} isHost={host} edition={roomConfig?.edition} onBackToLobby={() => go('lobby')} onStartAuction={() => go('auction')} />;
  if (type === 'auction') page = <AuctionPage auctionType={roomConfig?.auctionType || safeRead('ipl_auction_type', 'mega')} edition={roomConfig?.edition} userTeam={team} roomCode={roomCode} isHost={host} />;
  if (type === 'team') page = <TeamHQ roomCode={roomCode} userTeam={team} />;
  if (type === 'playingXI') page = <PlayingXIBroadcast roomCode={roomCode} userTeam={team} />;
  if (type === 'trades') page = <TradeWindow roomCode={roomCode} userTeam={team} isHost={host} />;

  return <><RoomNav roomCode={roomCode} active={type} />{page}<SeasonCaptainAnnouncement roomCode={roomCode} userTeam={team} isHost={host} /><TradeAlert roomCode={roomCode} teamName={team} /></>;
}

function AppRoutes() {
  const location = useLocation();
  const navigate = useNavigate();
  const [screen, setScreen] = useState(() => safeRead('ipl_screen', 'home'));
  const [auctionType, setAuctionType] = useState(() => safeRead('ipl_auction_type', 'mega'));
  const [retentionMode, setRetentionMode] = useState(() => safeRead('ipl_retention_mode', 'OFFICIAL_2025'));
  const [userTeam, setUserTeam] = useState(() => safeRead('ipl_user_team', 'RCB'));
  const [roomCode, setRoomCode] = useState(() => safeRead('ipl_room_code'));
  const [isHost, setIsHost] = useState(() => safeRead('ipl_is_host') === 'true');

  useEffect(() => {
    try {
      sessionStorage.setItem('ipl_screen', screen);
      sessionStorage.setItem('ipl_auction_type', auctionType);
      sessionStorage.setItem('ipl_retention_mode', retentionMode);
      sessionStorage.setItem('ipl_user_team', userTeam);
      sessionStorage.setItem('ipl_room_code', roomCode);
      sessionStorage.setItem('ipl_is_host', String(isHost));
    } catch { /* session persistence can be disabled by the browser */ }
  }, [screen, auctionType, retentionMode, userTeam, roomCode, isHost]);

  useEffect(() => {
    if (location.pathname === '/' && screen !== 'home' && roomCode) navigate(routeFor(screen, roomCode), { replace: true });
  }, [location.pathname, navigate, roomCode, screen]);

  const home = <HomePage
    auctionType={auctionType} setAuctionType={setAuctionType}
    retentionMode={retentionMode} setRetentionMode={setRetentionMode}
    userTeam={userTeam} setUserTeam={setUserTeam} setRoomCode={setRoomCode}
    setIsHost={setIsHost} setScreen={setScreen}
  />;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        className="v2-page-transition"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
      >
        <Suspense fallback={<div className="v2-loading" role="status">Loading CrickAuction arena…</div>}>
          <Routes location={location}>
            <Route path="/" element={home} />
            <Route path="/lobby/:roomId" element={<RoomRoute type="lobby" {...{ userTeam, isHost, setRoomCode, setUserTeam, setIsHost, setScreen }} />} />
            <Route path="/retention/:roomId" element={<RoomRoute type="retention" {...{ userTeam, isHost, setRoomCode, setUserTeam, setIsHost, setScreen }} />} />
            <Route path="/auction/:roomId" element={<RoomRoute type="auction" {...{ userTeam, isHost, setRoomCode, setUserTeam, setIsHost, setScreen }} />} />
            <Route path="/team/:roomId" element={<RoomRoute type="team" {...{ userTeam, isHost, setRoomCode, setUserTeam, setIsHost, setScreen }} />} />
            <Route path="/playing-xi/:roomId" element={<RoomRoute type="playingXI" {...{ userTeam, isHost, setRoomCode, setUserTeam, setIsHost, setScreen }} />} />
            <Route path="/trades/:roomId" element={<RoomRoute type="trades" {...{ userTeam, isHost, setRoomCode, setUserTeam, setIsHost, setScreen }} />} />
            <Route path="/3d-test" element={<AuctionRoom3D />} />
            <Route path="*" element={home} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </MotionConfig>
  );
}
