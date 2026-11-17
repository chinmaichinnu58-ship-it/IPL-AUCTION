import React, { useEffect, useState, useRef, useCallback } from 'react';
import api from '../services/api';
import socket from '../services/socket';
import { getRoomInviteUrl } from '../services/roomInvite';
import HomeButton from '../components/navigation/HomeButton';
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

function Icon({ name, size = 18, stroke = 2 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

/* Animated cricket background: line-art SVG symbols, CSS-only drift, light pointer parallax. */
const BG_ICONS = [
  { s: "bat", x: 3, y: 9, z: 112, r: -28, l: 2, c: "gold", m: 1 },
  { s: "ball", x: 17, y: 5, z: 62, r: 0, l: 3, c: "orange" },
  { s: "stumps", x: 30, y: 13, z: 92, r: 8, l: 1, c: "gold", m: 1 },
  { s: "batter", x: 45, y: 3, z: 124, r: 0, l: 2, c: "slate", m: 1 },
  { s: "helmet", x: 62, y: 9, z: 92, r: -10, l: 3, c: "gold" },
  { s: "trophy", x: 77, y: 4, z: 100, r: 10, l: 1, c: "gold", m: 1 },
  { s: "bowler", x: 90, y: 13, z: 124, r: 0, l: 2, c: "slate" },
  { s: "gavel", x: 7, y: 34, z: 92, r: -15, l: 3, c: "orange", m: 1 },
  { s: "ball", x: 23, y: 41, z: 52, r: 0, l: 1, c: "gold" },
  { s: "bat", x: 91, y: 40, z: 104, r: 35, l: 1, c: "gold", m: 1 },
  { s: "helmet", x: 2, y: 60, z: 100, r: 12, l: 2, c: "slate" },
  { s: "stumps", x: 14, y: 74, z: 100, r: -8, l: 3, c: "gold", m: 1 },
  { s: "bowler", x: 29, y: 84, z: 124, r: 0, l: 1, c: "slate" },
  { s: "bat", x: 46, y: 87, z: 112, r: 62, l: 2, c: "gold", m: 1 },
  { s: "ball", x: 61, y: 80, z: 70, r: 0, l: 3, c: "orange" },
  { s: "batter", x: 72, y: 76, z: 124, r: 0, l: 2, c: "slate", m: 1 },
  { s: "trophy", x: 86, y: 66, z: 92, r: -12, l: 3, c: "gold" },
  { s: "gavel", x: 93, y: 87, z: 92, r: 20, l: 1, c: "orange", m: 1 }
];

function LobbyBackground({ bgRef }) {
  return (
    <div className="lb-bg" ref={bgRef} aria-hidden="true">
      <svg width="0" height="0" style={{ position: "absolute" }} focusable="false">
        <defs>
          <symbol id="lb-ic-bat" viewBox="0 0 100 100">
            <path d="M43 40h14l3 46c0 6-5 9-10 9s-10-3-10-9z" />
            <path d="M50 46v42M47 40V12M53 40V12M46 12h8" />
          </symbol>
          <symbol id="lb-ic-ball" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="32" />
            <path d="M24 34c16 10 16 22 0 32M76 34c-16 10-16 22 0 32" />
            <path d="M30 40l5 2M32 50h6M30 60l5-2M70 40l-5 2M68 50h-6M70 60l-5-2" />
          </symbol>
          <symbol id="lb-ic-stumps" viewBox="0 0 100 100">
            <path d="M32 26v62M50 26v62M68 26v62" />
            <path d="M30 22h19M51 22h19M20 90h60" />
          </symbol>
          <symbol id="lb-ic-helmet" viewBox="0 0 100 100">
            <path d="M18 62C18 36 36 22 56 24c18 2 28 18 26 38z" />
            <path d="M18 62h16M56 62v20M66 62v20M76 62v16M52 70h28M52 80h26M42 62v14" />
          </symbol>
          <symbol id="lb-ic-trophy" viewBox="0 0 100 100">
            <path d="M34 16h32v22c0 12-8 20-16 20s-16-8-16-20z" />
            <path d="M34 22H22c0 12 6 18 14 20M66 22h12c0 12-6 18-14 20" />
            <path d="M50 58v14M38 72h24v12H38zM32 88h36" />
          </symbol>
          <symbol id="lb-ic-gavel" viewBox="0 0 100 100">
            <path d="M28 30L50 14l16 24-22 16z" />
            <path d="M52 46l30 38M58 90h34" />
          </symbol>
          <symbol id="lb-ic-batter" viewBox="0 0 100 100">
            <circle cx="46" cy="16" r="7" fill="currentColor" stroke="none" />
            <path d="M40 26h16l6 28H36z" fill="currentColor" stroke="none" />
            <path d="M42 52l-8 38M54 52l4 38" strokeWidth="7" />
            <path d="M54 32l22 16M76 48l8 34" strokeWidth="5" />
          </symbol>
          <symbol id="lb-ic-bowler" viewBox="0 0 100 100">
            <circle cx="44" cy="18" r="7" fill="currentColor" stroke="none" />
            <path d="M36 27l18 3-4 28H38z" fill="currentColor" stroke="none" />
            <path d="M52 30L66 6M38 30L22 46" strokeWidth="6" />
            <path d="M50 58l20 18 2 16M42 58L30 76 16 86" strokeWidth="7" />
          </symbol>
        </defs>
      </svg>

      {[1, 2, 3].map((layer) => (
        <div key={layer} className={`lb-layer lb-layer-${layer}`}>
          {BG_ICONS.map((ic, i) =>
            ic.l === layer ? (
              <span
                key={i}
                className={`lb-ic lb-ic-${ic.c} ${ic.m ? "" : "lb-ic-desktop"}`}
                style={{
                  left: `${ic.x}%`,
                  top: `${ic.y}%`,
                  width: ic.z,
                  height: ic.z,
                  "--rot": `${ic.r}deg`,
                  "--dur": `${34 + ((i * 7) % 22)}s`,
                  "--delay": `${-((i * 5) % 30)}s`,
                  "--dir": i % 2 ? 1 : -1
                }}
              >
                <svg viewBox="0 0 100 100" width="100%" height="100%">
                  <use href={`#lb-ic-${ic.s}`} />
                </svg>
              </span>
            ) : null
          )}
        </div>
      ))}
      <div className="lb-bg-vignette" />
    </div>
  );
}

function TeamLogo({ team, broken, onBroken, className = "" }) {
  return (
    <span className={`lb-logo ${className}`} style={{ "--team-accent": team.color }}>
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

/*
  auctionConfig (optional prop) — pass the room's real settings from wherever the room is loaded:
  { format, purse, squadLimit, minSquad, overseasLimit, rtmCards }
  Only fields that are actually provided are rendered; nothing is invented.
*/
function LobbyPage({ roomCode, userTeam, isHost, onStartAuction, onGoToRetention, auctionConfig, edition, onGoHome, stayInActiveRoom = false }) {
  const myManagerName = (() => {
    try {
      return localStorage.getItem("ipl_manager_name") || "Manager";
    } catch {
      return "Manager";
    }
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
  const containerRef = useRef(null);
  const prevConnectedRef = useRef([]);
  const bgRef = useRef(null);

  // Gentle pointer parallax for the background (skipped for reduced motion).
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return undefined;
    let frame = 0;
    const onMove = (e) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = bgRef.current;
        if (!el) return;
        el.style.setProperty("--px", (e.clientX / window.innerWidth - 0.5).toFixed(3));
        el.style.setProperty("--py", (e.clientY / window.innerHeight - 0.5).toFixed(3));
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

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

  // Broadcast our manager name to every device in the room using the existing triggerBanner relay
  const broadcastMyIdentity = useCallback(() => {
    if (!roomCode || !userTeam) return;
    socket.emit("triggerBanner", {
      roomId: roomCode,
      syncManager: { teamCode: userTeam, managerName: myManagerName }
    });
  }, [roomCode, userTeam, myManagerName]);

  // Also check /teams/:roomCode in case backend stores managerName/owner on team documents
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
    } catch {
      // Ignore if endpoint doesn't return manager names
    }
  }, [roomCode, updateTeamManagerMap]);

  // --- 100% PRESERVED SOCKET LOGIC + CROSS-DEVICE MANAGER NAME SYNC ---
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
      // Re-broadcast our name whenever a new manager joins so they immediately receive our name!
      setTimeout(broadcastMyIdentity, 180);
    });

    // Listen for cross-device manager name, retention navigation & chat syncs via triggerBanner/showBanner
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
  }, [roomCode, userTeam, isHost, myManagerName, onStartAuction, broadcastMyIdentity, fetchRoomTeamNames, stayInActiveRoom, updateTeamManagerMap]);

  // Keep existing join logs updated whenever a team's real manager name arrives over the socket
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
          color: meta?.color || "#F59E0B"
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

  // Dynamically update any join log entry once that team's manager name is synced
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
    const text = `🔥 Join ${myManagerName}'s live IPL Auction Room (${roomCode})! Pick your franchise here: ${inviteUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "IPL Auction Simulator",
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
        console.log("[HOST START RESPONSE]", response);

        if (!response?.success) {
            setLobbyError(
                response?.error || "Server did not confirm auction start."
            );
            setIsLaunching(false);
            return;
        }

        // Navigate only after backend confirms auction started.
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
      color: meta?.color || "#F59E0B",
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
    <div className="lb-screen" ref={containerRef}>
      <LobbyBackground bgRef={bgRef} />

      <div className="lb-shell">
        <header className="lb-hero">
          <nav className="lb-topnav" aria-label="Primary">
            <HomeButton onHome={onGoHome} />
            <div className="lb-brand-mark"><span className="lb-brand-ball">IPL</span><span>ARENA <i>•</i> LIVE AUCTION</span></div>
            <span className="lb-topnav-spacer" aria-hidden="true" />
          </nav>
          <h1 className="lb-title">AUCTION <span className="lb-gold">LOBBY</span></h1>

          <div className="lb-status-row">
            <span className="lb-chip lb-chip-room">
              <small>Room code</small>
              <strong>{roomCode || "----"}</strong>
            </span>
            <span className="lb-chip">
              <strong>{lobbySnapshot.room ? lobbySnapshot.room.participantCount : "…"}/{lobbySnapshot.room?.participantCapacity || 10}</strong> participants joined
            </span>
            <span className="lb-chip"><strong>{connectedTeams.length}</strong> managers online</span>
            <span className={`lb-chip lb-chip-online ${socketOnline ? "" : "is-off"}`}>
              <span className="lb-dot" />
              {socketOnline ? "Online" : "Reconnecting…"}
            </span>
          </div>
          <div className="lb-room-actions" aria-label="Room actions">
            <div><span>Next step</span><strong>{edition === "2026-mini" ? "Review retained rosters" : "Complete retentions"}</strong></div>
            <button type="button" className="lb-retention-btn" onClick={handleGoToRetention}>{edition === "2026-mini" ? "View retained rosters" : "Open retention centre"}</button>
            {isHost ? <div className="lb-host-actions">
              <button type="button" className="lb-start-btn lb-fill-bots-btn" onClick={() => setShowFillBots(true)} disabled={isFillingBots || Boolean(lobbySnapshot.room?.aiAssignmentsLocked) || Boolean(lobbySnapshot.room?.status && lobbySnapshot.room.status !== "WAITING")}>{isFillingBots ? "Assigning…" : "Fill AI Bots"}</button>
              <button type="button" className="lb-start-btn" onClick={handleHostStart} disabled={isLaunching}><Icon name="play" size={16} />{isLaunching ? "Starting..." : "Start Auction"}</button>
            </div> : <span className="lb-waiting">The host starts the auction when the room is ready.</span>}
          </div>
          {lobbyError && <p className="lb-error" role="alert">{lobbyError}</p>}
          {welcomeBack && <p className="lb-welcome" role="status">{welcomeBack}<button type="button" aria-label="Dismiss welcome message" onClick={() => setWelcomeBack('')}>×</button></p>}
        </header>

        {showFillBots && isHost && (
          <div className="lb-bot-modal-backdrop" role="presentation" onClick={() => !isFillingBots && setShowFillBots(false)}>
            <section className="lb-bot-modal" role="dialog" aria-modal="true" aria-labelledby="lb-bot-modal-title" onClick={event => event.stopPropagation()}>
              <span className="lb-bot-modal-kicker">HOST CONTROL</span>
              <h2 id="lb-bot-modal-title">Fill open franchises with AI managers?</h2>
              <p>{openFranchises.length} franchise{openFranchises.length === 1 ? "" : "s"} will receive an AI manager. Existing human assignments stay in place.</p>
              <div className="lb-bot-franchise-list" aria-label="Open franchises">
                {openFranchises.length ? openFranchises.map(team => <span key={team.code}>{team.code}</span>) : <small>There are no unoccupied franchises.</small>}
              </div>
              <div className="lb-bot-modal-actions">
                <button type="button" onClick={() => setShowFillBots(false)} disabled={isFillingBots}>Cancel</button>
                <button type="button" onClick={handleFillBots} disabled={isFillingBots || !openFranchises.length}>{isFillingBots ? "Assigning…" : `Confirm · ${openFranchises.length}`}</button>
              </div>
            </section>
          </div>
        )}

        {/* INVITE PANEL */}
        <section className="lb-card lb-invite" aria-label="Invite managers">
          <div className="lb-invite-label">
            <span>Invitation link</span>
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
              <button type="button" className={`lb-copy-btn ${justCopied ? "done" : ""}`} onClick={handleCopyInvite}>
                <Icon name={justCopied ? "check" : "copy"} size={16} />
                {justCopied ? "Copied" : "Copy link"}
              </button>
              <button type="button" className="lb-icon-btn lb-icon-wa" onClick={handleWhatsAppShare} title="Share on WhatsApp" aria-label="Share on WhatsApp">
                <Icon name="chat" />
              </button>
              <button type="button" className="lb-share-btn" onClick={handleNativeShare}>
                <Icon name="share" size={16} />
                Share
              </button>
            </div>
          </div>
        </section>

        <div className="lb-grid">
          {/* LEFT: FRANCHISE LINEUP */}
          <section className="lb-card lb-teams" aria-labelledby="lb-teams-title">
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
                    style={{ "--team-accent": team.color }}
                    title={team.full}
                    aria-label={`${team.full}: ${manager ? `${isBot ? "AI-controlled" : "human-controlled"}, managed by ${manager}` : "open"}`}
                  >
                    {isMyTeam && <span className="lb-tile-check" aria-hidden="true"><Icon name="check" size={12} stroke={3} /></span>}
                    <TeamLogo team={team} broken={brokenLogos[team.code]} onBroken={markBroken(team.code)} />
                    <span className="lb-tile-copy">
                      <span className="lb-tile-code">{team.code}</span>
                      <strong className="lb-tile-name">{team.full}</strong>
                      {manager ? (
                        <small className={`lb-tile-mgr ${isBot ? "is-ai" : "is-human"}`}><span className="lb-dot lb-dot-sm" /><span>{manager}{isBot ? ` · ${lobbyTeam?.strategy || "Balanced"}` : " · Human"}</span></small>
                      ) : (
                        <small className="lb-tile-open">Open</small>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* RIGHT: MANAGERS / CHAT / RULES */}
          <section className="lb-card lb-activity">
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
                      <div className="lb-chat-empty">
                        <Icon name="chat" size={28} />
                        <strong>No messages yet</strong>
                        <span>Say hello to your fellow managers. Joins and messages appear here.</span>
                      </div>
                    )}
                    {activityLogs.map((item) => {
                      const meta = ALL_IPL_TEAMS.find(t => t.code === item.teamCode);
                      if (item.type === "join") {
                        return (
                          <div key={item.id} className="lb-feed-event">
                            <span className="lb-feed-dot" />
                            <span>
                              <strong>{item.managerName}</strong> joined as{" "}
                              <strong style={{ color: item.color }}>{item.teamName}</strong>
                            </span>
                          </div>
                        );
                      }
                      const mine = item.teamCode === userTeam && item.managerName === myManagerName;
                      return (
                        <div key={item.id} className={`lb-msg ${mine ? "mine" : ""}`} style={{ "--team-accent": item.color }}>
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
                      <Icon name="send" size={17} />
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
                          {isMe && isHost && <span className="lb-pill lb-pill-host">Host</span>}
                          <span className={`lb-status ${online ? "online" : ""}`}>
                            <span className={`lb-dot lb-dot-sm ${online ? "" : "off"}`} />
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
                        <span className="lb-rule-val lb-green">{edition === "2026-mini" ? "₹125 Cr" : "₹120 Cr"}</span>
                      </div>
                      <div className="lb-rule">
                        <span className="lb-rule-icon"><Icon name="trade" /></span>
                        <span className="lb-rule-copy">
                          <strong>Live trade window</strong>
                          <small>Trade players and cash between franchises</small>
                        </span>
                        <span className="lb-rule-val lb-green">Enabled</span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>

        <footer className="lb-footer">
          <span>Made with ❤️ by <strong>CHINMAY N</strong></span>
          <button type="button" className="lb-footer-btn" onClick={() => setShowDevModal(true)}>
            System Info
          </button>
        </footer>
      </div>

      {showDevModal && (
        <div className="aww-modal-overlay" onClick={() => setShowDevModal(false)}>
          <div className="aww-modal" onClick={e => e.stopPropagation()}>
            <button className="aww-modal-close" onClick={() => setShowDevModal(false)}>✕</button>
            <h2 className="modal-title">CHINMAY N</h2>
            <h4 className="modal-subtitle">LEAD ARCHITECT & DEVELOPER</h4>
            <p className="modal-quote">"Building immersive digital realities, one bid at a time."</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default LobbyPage;
