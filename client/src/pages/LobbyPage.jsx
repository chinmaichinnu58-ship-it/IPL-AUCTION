import React, { useEffect, useState, useRef, useCallback } from 'react';
import api from '../services/api';
import socket from '../services/socket';
import { getRoomInviteUrl } from '../services/roomInvite';
import HomeButton from '../components/navigation/HomeButton';
import {
  DarkModal,
  EmptyState,
  GlassCard,
  PageBackground,
  PrimaryButton,
  SecondaryButton,
  StatusBadge
} from '../components/ui';
import './LobbyPage.css';

const ALL_IPL_TEAMS = [
  { code: "MI", name: "Mumbai", full: "Mumbai Indians", color: "#005DA0", logo: "/logos/mi.png" },
  { code: "CSK", name: "Chennai", full: "Chennai Super Kings", color: "#F59E0B", logo: "/logos/csk.png" },
  { code: "RCB", name: "Bangalore", full: "Royal Challengers Bengaluru", color: "#E11D48", logo: "/logos/rcb.png" },
  { code: "KKR", name: "Kolkata", full: "Kolkata Knight Riders", color: "#6D28D9", logo: "/logos/kkr.png" },
  { code: "DC", name: "Delhi", full: "Delhi Capitals", color: "#2563EB", logo: "/logos/dc.png" },
  { code: "PBKS", name: "Punjab", full: "Punjab Kings", color: "#DC2626", logo: "/logos/pbks.png" },
  { code: "RR", name: "Rajasthan", full: "Rajasthan Royals", color: "#DB2777", logo: "/logos/rr.png" },
  { code: "SRH", name: "Hyderabad", full: "Sunrisers Hyderabad", color: "#EA580C", logo: "/logos/srh.png" },
  { code: "GT", name: "Gujarat", full: "Gujarat Titans", color: "#0284C7", logo: "/logos/gt.png" },
  { code: "LSG", name: "Lucknow", full: "Lucknow Super Giants", color: "#06B6D4", logo: "/logos/lsg.png" }
];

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

const ICON_PATHS = {
  copy: ["M11 9h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z", "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"],
  check: ["M20 6 9 17l-5-5"],
  chat: ["M7.9 20A9 9 0 1 0 4 16.1L2 22z"],
  share: ["M15 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0", "M3 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0", "M15 19a3 3 0 1 0 6 0 3 3 0 1 0-6 0", "M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"],
  play: ["M6 4l14 8-14 8z"],
  send: ["M22 2 11 13", "M22 2l-7 20-4-9-9-4z"],
  clock: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 6v6l4 2"],
  wallet: ["M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1", "M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"],
  trade: ["M17 3l4 4-4 4", "M3 7h18", "M7 21l-4-4 4-4", "M21 17H3"]
};

function Icon({ name, size = 16, stroke = 2 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

function TeamLogo({ team, broken, onBroken, className = "" }) {
  return (
    <span className={`lb-logo ${className}`}>
      {!broken ? (
        <img
          src={team.logo}
          alt={`${team.full} logo`}
          loading="lazy"
          draggable="false"
          onError={(e) => {
            if (team && REMOTE_LOGOS[team.code] && e.target.src !== REMOTE_LOGOS[team.code]) {
              e.target.src = REMOTE_LOGOS[team.code];
            } else if (onBroken) {
              onBroken(e);
            }
          }}
        />
      ) : (
        <span className="lb-logo-fallback">{team.code}</span>
      )}
    </span>
  );
}

const formatTime = (ts) => {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
};

function LobbyPage({ roomCode, userTeam, isHost, onStartAuction, onGoToRetention, auctionConfig, edition, onGoHome, stayInActiveRoom = false }) {
  const myManagerName = (() => {
    try { return localStorage.getItem("ipl_manager_name") || "Manager"; } catch { return "Manager"; }
  })();

  const [connectedTeams, setConnectedTeams] = useState([]);
  const [managerNamesByTeam, setManagerNamesByTeam] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`roomManagers_${roomCode}`) || "{}");
      if (userTeam) saved[userTeam] = myManagerName;
      return saved;
    } catch {
      return userTeam ? { [userTeam]: myManagerName } : {};
    }
  });
  const [brokenLogos, setBrokenLogos] = useState({});
  const [showDevModal, setShowDevModal] = useState(false);
  const [copyState, setCopyState] = useState("Copy");
  const [lobbyError, setLobbyError] = useState("");
  const [isLaunching, setIsLaunching] = useState(false);
  const [activeTab, setActiveTab] = useState("feed");
  const [activityLogs, setActivityLogs] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [lobbySnapshot, setLobbySnapshot] = useState({ teams: [] });
  const [showFillBots, setShowFillBots] = useState(false);
  const [isFillingBots, setIsFillingBots] = useState(false);
  const [welcomeBack, setWelcomeBack] = useState(() => {
    try {
      const message = sessionStorage.getItem('ipl_room_welcome') || '';
      sessionStorage.removeItem('ipl_room_welcome');
      return message;
    } catch { return ''; }
  });

  const [socketOnline, setSocketOnline] = useState(!!socket.connected);
  const chatListRef = useRef(null);
  const prevConnectedRef = useRef([]);

  useEffect(() => {
    const up = () => setSocketOnline(true);
    const down = () => setSocketOnline(false);
    socket.on("connect", up);
    socket.on("disconnect", down);
    return () => {
      socket.off("connect", up);
      socket.off("disconnect", down);
    };
  }, []);

  const inviteUrl = getRoomInviteUrl(roomCode);
  const openFranchises = (lobbySnapshot.teams || []).filter(team => team.available);
  const refreshLobbySnapshot = useCallback(async () => {
    if (!roomCode) return;
    try {
      const response = await api.get(`/lobby/${encodeURIComponent(roomCode)}`);
      setLobbySnapshot(response.data || { teams: [] });
    } catch {}
  }, [roomCode]);

  useEffect(() => {
    refreshLobbySnapshot();
    const refresh = () => refreshLobbySnapshot();
    socket.on("aiBotAssignmentsUpdated", refresh);
    socket.on("roomParticipantsUpdated", refresh);
    return () => {
      socket.off("aiBotAssignmentsUpdated", refresh);
      socket.off("roomParticipantsUpdated", refresh);
    };
  }, [refreshLobbySnapshot]);

  const handleFillBots = async () => {
    if (isFillingBots) return;
    setIsFillingBots(true);
    setLobbyError("");
    try {
      const response = await api.post(`/lobby/${encodeURIComponent(roomCode)}/fill-ai-bots`);
      const assigned = response.data?.assigned || [];
      setShowFillBots(false);
      await refreshLobbySnapshot();
      setLobbyError(assigned.length ? `AI managers assigned to ${assigned.join(", ")}.` : "All available franchises already have managers.");
    } catch (error) {
      setLobbyError(error.response?.data?.message || "Could not assign AI managers.");
    } finally {
      setIsFillingBots(false);
    }
  };

  const updateTeamManagerMap = useCallback((newEntries) => {
    if (!newEntries || Object.keys(newEntries).length === 0) return;
    setManagerNamesByTeam(prev => {
      const merged = { ...prev, ...newEntries, [userTeam]: myManagerName };
      try {
        localStorage.setItem(`roomManagers_${roomCode}`, JSON.stringify(merged));
      } catch {}
      return merged;
    });
  }, [roomCode, userTeam, myManagerName]);

  const broadcastMyIdentity = useCallback(() => {
    if (!roomCode || !userTeam) return;
    socket.emit("triggerBanner", {
      roomId: roomCode,
      syncManager: { teamCode: userTeam, managerName: myManagerName }
    });
  }, [roomCode, userTeam, myManagerName]);

  const fetchRoomTeamNames = useCallback(async () => {
    if (!roomCode) return;
    try {
      const res = await api.get(`/teams/${roomCode}`);
      const payload = res.data;
      const list = Array.isArray(payload) ? payload : (Array.isArray(payload?.teams) ? payload.teams : []);
      const found = {};
      list.forEach(t => {
        const mgr = t?.managerName || t?.owner || t?.userName || t?.player;
        if (t?.teamName && mgr) found[t.teamName] = mgr;
      });
      if (Object.keys(found).length > 0) updateTeamManagerMap(found);
    } catch {}
  }, [roomCode, updateTeamManagerMap]);

  useEffect(() => {
    const joinRoomAgain = () => {
      if (roomCode) {
        socket.emit(
          "joinRoom",
          { roomId: roomCode, teamName: userTeam, isHost, managerName: myManagerName, sessionToken: sessionStorage.getItem("ipl_session_token") || "" },
          (response) => {
            if (response && response.auctionStarted && !stayInActiveRoom) {
              onStartAuction();
            }
          }
        );
        setTimeout(broadcastMyIdentity, 250);
        fetchRoomTeamNames();
      }
    };

    joinRoomAgain();
    socket.on("connect", joinRoomAgain);
    const handleAuctionStarted = () => {
      if (!stayInActiveRoom) onStartAuction();
    };
    socket.on("auctionStartedGlobally", handleAuctionStarted);

    socket.on("activeManagersUpdate", (data = {}) => {
      const teams = Array.isArray(data.connectedList) ? data.connectedList : [];
      const normalizedCodes = [];
      const discoveredNames = {};

      teams.forEach(item => {
        if (typeof item === "string") {
          normalizedCodes.push(item);
        } else if (item?.teamName) {
          normalizedCodes.push(item.teamName);
          if (item.managerName || item.userName || item.name) {
            discoveredNames[item.teamName] = item.managerName || item.userName || item.name;
          }
        }
      });

      setConnectedTeams(normalizedCodes.filter(Boolean));
      updateTeamManagerMap(discoveredNames);
      setTimeout(broadcastMyIdentity, 180);
    });

    const handleBannerRelay = (payload = {}) => {
      const info = payload.soldInfo || payload.unsoldInfo || payload;
      if (info?.goToRetention || payload?.goToRetention) {
        if (typeof onGoToRetention === "function") {
          onGoToRetention();
        }
      }
      if (info?.syncManager) {
        const { teamCode, managerName } = info.syncManager;
        if (teamCode && managerName) {
          updateTeamManagerMap({ [teamCode]: managerName });
        }
      }
      if (info?.syncChat) {
        const msg = info.syncChat;
        setActivityLogs(curr => {
          if (curr.some(x => x.id === msg.id)) return curr;
          return [...curr, msg];
        });
      }
    };

    socket.on("triggerBanner", handleBannerRelay);
    socket.on("showBanner", handleBannerRelay);
    socket.on("bannerTriggered", handleBannerRelay);

    return () => {
      socket.off("connect", joinRoomAgain);
      socket.off("auctionStartedGlobally", handleAuctionStarted);
      socket.off("activeManagersUpdate");
      socket.off("triggerBanner", handleBannerRelay);
      socket.off("showBanner", handleBannerRelay);
      socket.off("bannerTriggered", handleBannerRelay);
    };
  }, [roomCode, userTeam, isHost, myManagerName, onStartAuction, onGoToRetention, broadcastMyIdentity, fetchRoomTeamNames, stayInActiveRoom, updateTeamManagerMap]);

  useEffect(() => {
    const prev = prevConnectedRef.current;
    const newlyJoined = connectedTeams.filter(t => !prev.includes(t));
    if (newlyJoined.length > 0) {
      const newEntries = newlyJoined.map(teamCode => {
        const meta = ALL_IPL_TEAMS.find(t => t.code === teamCode);
        const mgrName = teamCode === userTeam
          ? myManagerName
          : (managerNamesByTeam[teamCode] || "Manager");
        return {
          id: `join-${teamCode}`,
          type: "join",
          teamCode,
          managerName: mgrName,
          teamName: meta?.name || teamCode,
          color: meta?.color || "#FFFFFF"
        };
      });
      setActivityLogs(curr => {
        const existingIds = new Set(curr.map(x => x.id));
        const filtered = newEntries.filter(x => !existingIds.has(x.id));
        return [...curr, ...filtered];
      });
    }
    prevConnectedRef.current = connectedTeams;
  }, [connectedTeams, userTeam, myManagerName, managerNamesByTeam]);

  useEffect(() => {
    setActivityLogs(curr =>
      curr.map(item => {
        if (item.type === "join" && managerNamesByTeam[item.teamCode]) {
          return { ...item, managerName: managerNamesByTeam[item.teamCode] };
        }
        return item;
      })
    );
  }, [managerNamesByTeam]);

  useEffect(() => {
    const el = chatListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [activityLogs.length, activeTab]);

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopyState("Copied ✓");
      setTimeout(() => setCopyState("Copy"), 2200);
    } catch {
      window.prompt("Copy this invite link and send it to your friends:", inviteUrl);
    }
  };

  const handleWhatsAppShare = () => {
    const text = `Join ${myManagerName}'s live IPL Auction Room (${roomCode})! Pick your franchise here: ${inviteUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "CrickAuction · IPL Auction Simulator",
          text: `Join ${myManagerName}'s IPL Auction Room (${roomCode})!`,
          url: inviteUrl
        });
      } catch {}
    } else {
      handleCopyInvite();
    }
  };

  const handleGoToRetention = async () => {
    if (isHost && roomCode) {
      try {
        await api.post(`/auction/retention/auto-bots`, { roomId: roomCode });
      } catch (error) {
        setLobbyError(error.response?.data?.message || "Could not prepare AI retention selections.");
        return;
      }
    }
    if (isHost && roomCode) {
      socket.emit("triggerBanner", {
        roomId: roomCode,
        goToRetention: true
      });
    }
    if (typeof onGoToRetention === "function") {
      onGoToRetention();
    }
  };

  const handleHostStart = () => {
    if (isLaunching) return;
    setIsLaunching(true);
    setLobbyError("");
    broadcastMyIdentity();
    socket.emit("hostStartedAuction", roomCode, (response) => {
      if (!response?.success) {
        setLobbyError(response?.error || "Server did not confirm auction start.");
        setIsLaunching(false);
        return;
      }
      onStartAuction();
      setIsLaunching(false);
    });
  };

  const handleSendLocalMessage = (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const meta = ALL_IPL_TEAMS.find(t => t.code === userTeam);
    const chatObj = {
      id: `${Date.now()}-${userTeam}`,
      type: "chat",
      teamCode: userTeam,
      managerName: myManagerName,
      teamName: meta?.name || userTeam,
      color: meta?.color || "#FFFFFF",
      ts: Date.now(),
      text: chatInput.trim()
    };
    setActivityLogs(curr => [...curr, chatObj]);
    socket.emit("triggerBanner", {
      roomId: roomCode,
      syncChat: chatObj
    });
    setChatInput("");
  };

  const myTeamMeta = ALL_IPL_TEAMS.find(t => t.code === userTeam) || ALL_IPL_TEAMS[0];
  const justCopied = copyState === "Copied ✓";
  const markBroken = (code) => () => setBrokenLogos(prev => ({ ...prev, [code]: true }));

  const cfg = auctionConfig || {};
  const ruleRows = [
    cfg.format != null && { icon: "trade", label: "Auction format", sub: "How lots are run in this room", val: cfg.format },
    cfg.purse != null && { icon: "wallet", label: "Starting purse", sub: "Per franchise", val: cfg.purse },
    cfg.squadLimit != null && { icon: "chat", label: "Squad limit", sub: "Maximum players per squad", val: cfg.squadLimit },
    cfg.minSquad != null && { icon: "check", label: "Minimum squad", sub: "Players required to finish", val: cfg.minSquad },
    cfg.overseasLimit != null && { icon: "share", label: "Overseas limit", sub: "Maximum overseas players", val: cfg.overseasLimit },
    cfg.rtmCards != null && { icon: "clock", label: "RTM cards", sub: "Right to Match per franchise", val: cfg.rtmCards }
  ].filter(Boolean);

  return (
    <PageBackground className="lb-screen">
      <div className="lb-shell">
        <header className="lb-hero">
          <nav className="lb-topnav" aria-label="Primary">
            <HomeButton onHome={onGoHome} />
            <div className="lb-brand-mark">
              <span className="lb-brand-ball">CA</span>
              <span>CRICKAUCTION · LIVE LOBBY</span>
            </div>
            <StatusBadge variant={socketOnline ? "live" : "danger"} dot>
              {socketOnline ? "Online" : "Reconnecting…"}
            </StatusBadge>
          </nav>

          <h1 className="lb-title">AUCTION <span>LOBBY</span></h1>

          <div className="lb-status-row">
            <span className="lb-chip lb-chip-room">
              <small>ROOM</small>
              <strong>{roomCode || "----"}</strong>
            </span>
            <span className="lb-chip">
              <strong>{lobbySnapshot.room ? lobbySnapshot.room.participantCount : "…"}/{lobbySnapshot.room?.participantCapacity || 10}</strong> participants joined
            </span>
            <span className="lb-chip"><strong>{connectedTeams.length}</strong> managers online</span>
            {lobbySnapshot.room?.status && (
              <StatusBadge variant={lobbySnapshot.room.status === "IN_PROGRESS" ? "live" : "default"}>
                {lobbySnapshot.room.status}
              </StatusBadge>
            )}
          </div>

          <div className="lb-room-actions" aria-label="Room actions">
            <div className="lb-room-next">
              <span>NEXT STEP</span>
              <strong>{edition === "2026-mini" ? "Review retained rosters" : "Complete retentions"}</strong>
            </div>
            <div className="lb-action-cluster">
              <SecondaryButton onClick={handleGoToRetention}>
                {edition === "2026-mini" ? "View retained rosters" : "Open retention centre"}
              </SecondaryButton>
              {isHost ? (
                <>
                  <SecondaryButton
                    onClick={() => setShowFillBots(true)}
                    disabled={isFillingBots || Boolean(lobbySnapshot.room?.aiAssignmentsLocked) || Boolean(lobbySnapshot.room?.status && lobbySnapshot.room.status !== "WAITING")}
                  >
                    {isFillingBots ? "Assigning…" : "Fill AI Bots"}
                  </SecondaryButton>
                  <PrimaryButton onClick={handleHostStart} disabled={isLaunching}>
                    <Icon name="play" size={15} />
                    {isLaunching ? "Starting..." : "Start Auction"}
                  </PrimaryButton>
                </>
              ) : (
                <span className="lb-waiting">The host starts the auction when the room is ready.</span>
              )}
            </div>
          </div>

          {lobbyError && <p className="lb-error" role="alert">{lobbyError}</p>}
          {welcomeBack && (
            <p className="lb-welcome" role="status">
              {welcomeBack}
              <button type="button" aria-label="Dismiss welcome message" onClick={() => setWelcomeBack('')}>×</button>
            </p>
          )}
        </header>

        <DarkModal
          open={showFillBots && isHost}
          onClose={() => !isFillingBots && setShowFillBots(false)}
          title="Fill open franchises with AI managers?"
          subtitle="HOST CONTROL"
          ariaLabelledBy="lb-bot-modal-title"
        >
          <p style={{ margin: 0, color: 'var(--ca-text-secondary)' }}>
            {openFranchises.length} franchise{openFranchises.length === 1 ? "" : "s"} will receive an AI manager. Existing human assignments stay in place.
          </p>
          <div className="lb-bot-franchise-list" aria-label="Open franchises">
            {openFranchises.length ? openFranchises.map(team => <span key={team.code}>{team.code}</span>) : <small>There are no unoccupied franchises.</small>}
          </div>
          <div className="lb-bot-modal-actions">
            <SecondaryButton onClick={() => setShowFillBots(false)} disabled={isFillingBots}>Cancel</SecondaryButton>
            <PrimaryButton onClick={handleFillBots} disabled={isFillingBots || !openFranchises.length}>
              {isFillingBots ? "Assigning…" : `Confirm · ${openFranchises.length}`}
            </PrimaryButton>
          </div>
        </DarkModal>

        <GlassCard className="lb-invite" aria-label="Invite managers">
          <div className="lb-invite-label">
            <span>INVITATION LINK</span>
            <span className={`lb-copied ${justCopied ? "show" : ""}`} role="status" aria-live="polite">
              {justCopied ? "Link copied to clipboard" : ""}
            </span>
          </div>
          <div className="lb-invite-row">
            <input
              type="text"
              readOnly
              className="lb-invite-input"
              value={inviteUrl}
              aria-label="Invite link"
              onClick={e => e.target.select()}
            />
            <div className="lb-invite-actions">
              <SecondaryButton size="sm" onClick={handleCopyInvite}>
                <Icon name={justCopied ? "check" : "copy"} size={15} />
                {justCopied ? "Copied" : "Copy link"}
              </SecondaryButton>
              <SecondaryButton size="sm" onClick={handleWhatsAppShare} title="Share on WhatsApp" aria-label="Share on WhatsApp">
                <Icon name="chat" size={15} />
              </SecondaryButton>
              <SecondaryButton size="sm" onClick={handleNativeShare}>
                <Icon name="share" size={15} />
                Share
              </SecondaryButton>
            </div>
          </div>
        </GlassCard>

        <div className="lb-grid">
          <GlassCard className="lb-teams" aria-labelledby="lb-teams-title">
            <div className="lb-card-head">
              <h2 id="lb-teams-title" className="lb-card-title">Franchise lineup</h2>
              <span className="lb-me">
                <TeamLogo team={myTeamMeta} broken={brokenLogos[myTeamMeta.code]} onBroken={markBroken(myTeamMeta.code)} className="lb-logo-xs" />
                <span>{myManagerName} · {myTeamMeta.code}</span>
              </span>
            </div>

            <div className="lb-team-grid">
              {ALL_IPL_TEAMS.map((team) => {
                const isConnected = connectedTeams.includes(team.code);
                const isMyTeam = userTeam === team.code;
                const lobbyTeam = (lobbySnapshot.teams || []).find(item => item.code === team.code);
                const isBot = Boolean(lobbyTeam?.isAI);
                const manager = isBot
                  ? "AI Manager"
                  : isMyTeam
                    ? myManagerName
                    : isConnected
                      ? (managerNamesByTeam[team.code] || "Joined")
                      : lobbyTeam && !lobbyTeam.available
                        ? (lobbyTeam.managerName || "Human manager")
                        : null;

                return (
                  <div
                    key={team.code}
                    className={`lb-tile ${isConnected ? "is-connected" : manager ? "is-assigned" : "is-open"} ${isMyTeam ? "is-mine" : ""}`}
                    title={team.full}
                    aria-label={`${team.full}: ${manager ? `${isBot ? "AI-controlled" : "human-controlled"}, managed by ${manager}` : "open"}`}
                  >
                    {isMyTeam && <span className="lb-tile-check" aria-hidden="true"><Icon name="check" size={12} stroke={3} /></span>}
                    <TeamLogo team={team} broken={brokenLogos[team.code]} onBroken={markBroken(team.code)} />
                    <span className="lb-tile-copy">
                      <span className="lb-tile-code">{team.code}</span>
                      <strong className="lb-tile-name">{team.full}</strong>
                      {manager ? (
                        <small className="lb-tile-mgr">
                          <span className={`lb-dot ${isConnected || isMyTeam ? "" : "off"}`} />
                          <span>{manager}{isBot ? ` · ${lobbyTeam?.strategy || "Balanced"}` : " · Human"}</span>
                        </small>
                      ) : (
                        <small className="lb-tile-open">Open</small>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </GlassCard>

          <GlassCard className="lb-activity">
            <div className="lb-tabs" role="tablist">
              {[
                ["managers", <>Online <span className="lb-tab-badge">{connectedTeams.length}/10</span></>],
                ["feed", "Room Chat"],
                ["settings", "Rules"]
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === id}
                  className={`lb-tab ${activeTab === id ? "active" : ""}`}
                  onClick={() => setActiveTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="lb-tab-body" key={activeTab} aria-live="polite">
              {activeTab === "feed" && (
                <div className="lb-feed">
                  <div className="lb-feed-list" ref={chatListRef}>
                    {activityLogs.length === 0 && (
                      <EmptyState
                        icon={<Icon name="chat" size={26} />}
                        title="No messages yet"
                        description="Say hello to your fellow managers. Joins and messages appear here."
                      />
                    )}
                    {activityLogs.map((item) => {
                      const meta = ALL_IPL_TEAMS.find(t => t.code === item.teamCode);
                      if (item.type === "join") {
                        return (
                          <div key={item.id} className="lb-feed-event">
                            <span className="lb-feed-dot" />
                            <span>
                              <strong>{item.managerName}</strong> joined as <strong>{item.teamName}</strong>
                            </span>
                          </div>
                        );
                      }
                      const mine = item.teamCode === userTeam && item.managerName === myManagerName;
                      return (
                        <div key={item.id} className={`lb-msg ${mine ? "mine" : ""}`}>
                          {meta && <TeamLogo team={meta} broken={brokenLogos[meta.code]} onBroken={markBroken(meta.code)} className="lb-logo-xs" />}
                          <div className="lb-msg-body">
                            <div className="lb-msg-meta">
                              <strong>{item.managerName}</strong>
                              <span>{item.teamCode}</span>
                              {item.ts && <time>{formatTime(item.ts)}</time>}
                            </div>
                            <p className="lb-bubble">{item.text}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <form className="lb-chat-bar" onSubmit={handleSendLocalMessage}>
                    <input
                      type="text"
                      className="lb-chat-input"
                      placeholder={`Message as ${myManagerName}...`}
                      aria-label="Chat message"
                      maxLength={300}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                    />
                    <button type="submit" className="lb-chat-send" aria-label="Send message" disabled={!chatInput.trim()}>
                      <Icon name="send" size={16} />
                    </button>
                  </form>
                </div>
              )}

              {activeTab === "managers" && (
                <div className="lb-managers">
                  {ALL_IPL_TEAMS.map((team) => {
                    const online = connectedTeams.includes(team.code);
                    const isMe = team.code === userTeam;
                    const mgr = isMe
                      ? myManagerName
                      : (managerNamesByTeam[team.code] || (online ? "Manager" : null));
                    return (
                      <div key={team.code} className={`lb-manager-row ${online ? "" : "is-open"}`}>
                        <span className="lb-manager-left">
                          <TeamLogo team={team} broken={brokenLogos[team.code]} onBroken={markBroken(team.code)} className="lb-logo-sm" />
                          <span className="lb-manager-text">
                            <span className="lb-manager-name">{team.full}</span>
                            <small>
                              {mgr || "Open slot"}
                              {isMe && " (you)"}
                            </small>
                          </span>
                        </span>
                        <span className="lb-manager-badges">
                          {isMe && isHost && <span className="lb-pill-host">Host</span>}
                          <span className={`lb-status ${online ? "online" : ""}`}>
                            <span className={`lb-dot ${online ? "" : "off"}`} />
                            {online ? "Online" : "Offline"}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {activeTab === "settings" && (
                <div className="lb-rules">
                  {ruleRows.length > 0 ? (
                    ruleRows.map((r) => (
                      <div className="lb-rule" key={r.label}>
                        <span className="lb-rule-icon"><Icon name={r.icon} /></span>
                        <span className="lb-rule-copy">
                          <strong>{r.label}</strong>
                          <small>{r.sub}</small>
                        </span>
                        <span className="lb-rule-val">{String(r.val)}</span>
                      </div>
                    ))
                  ) : (
                    <>
                      <div className="lb-rule">
                        <span className="lb-rule-icon"><Icon name="clock" /></span>
                        <span className="lb-rule-copy">
                          <strong>Configurable bid timer</strong>
                          <small>Switch between 10s and 5s anytime inside the room</small>
                        </span>
                        <span className="lb-rule-val">10s / 5s</span>
                      </div>
                      <div className="lb-rule">
                        <span className="lb-rule-icon"><Icon name="wallet" /></span>
                        <span className="lb-rule-copy">
                          <strong>Starting purse</strong>
                          <small>{edition === "2026-mini" ? "₹125 Cr starting purse less supplied retained salaries" : "Official IPL Mega Auction purse"}</small>
                        </span>
                        <span className="lb-rule-val">{edition === "2026-mini" ? "₹125 Cr" : "₹120 Cr"}</span>
                      </div>
                      <div className="lb-rule">
                        <span className="lb-rule-icon"><Icon name="trade" /></span>
                        <span className="lb-rule-copy">
                          <strong>Live trade window</strong>
                          <small>Trade players and cash between franchises</small>
                        </span>
                        <span className="lb-rule-val">Enabled</span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </GlassCard>
        </div>

        <footer className="lb-footer">
          <span>Made with ❤️ by <strong>CHINMAY N</strong></span>
          <SecondaryButton size="sm" onClick={() => setShowDevModal(true)}>
            System Info
          </SecondaryButton>
        </footer>
      </div>

      <DarkModal
        open={showDevModal}
        onClose={() => setShowDevModal(false)}
        title="CHINMAY N"
        subtitle="LEAD ARCHITECT & DEVELOPER"
      >
        <p className="modal-quote">&ldquo;Building immersive digital realities, one bid at a time.&rdquo;</p>
      </DarkModal>
    </PageBackground>
  );
}

export default LobbyPage;
