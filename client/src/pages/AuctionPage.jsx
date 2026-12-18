import { useState, useEffect, useCallback, useRef, useLayoutEffect } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import socket from "../services/socket";
import SquadIntelligence from "../components/SquadIntelligence";
import TeamDashboard from "../components/TeamDashboard";
import AuctionCompletionDashboard from "../components/AuctionCompletionDashboard";
import TopThreePressConference from "../components/TopThreePressConference";
import AuctionTimer, { AuctionTimerProgress } from "../components/AuctionTimer";
import GlobalRatingSummary from "../components/GlobalRatingSummary";
import FranchiseRankingsPanel from "../components/FranchiseRankingsPanel";
import usePlayerRatings from "../hooks/usePlayerRatings";
import { publishAuctionTimer } from "../services/auctionTimerStore";
import { shouldApplyAuctionSnapshot } from "../services/auctionSnapshotOrder";
import { getPlayerRichStats } from "../auction/playerStats";
import { resolvePlayerPhoto } from "../auction/playerPhoto";
import { getConfirmedSaleInfo, getSaleEventKey, getTeamAnthemSource, markSaleEventSeen } from "../auction/saleSound.js";
import completeSquads from "../retention/ipl2024/completeSquads.json";
import "./AuctionPage.css";

function normalizePlayerName(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const resolveArenaPlayerPhoto = (player, records = {}) => {
  const name = player?.name || player?.playerName || player?.fullName || "";
  return resolvePlayerPhoto(player, records[normalizePlayerName(name)]);
};

const player2024Map = new Map();
if (completeSquads && completeSquads.teams) {
  Object.entries(completeSquads.teams).forEach(([teamCode, players]) => {
    (players || []).forEach(player => {
      if (!player || !player.name) return;
      const key = normalizePlayerName(player.name);
      const candidates = player2024Map.get(key) || [];
      candidates.push({
        franchise: teamCode,
        role: player.role,
        dateOfBirth: player.dateOfBirth || null
      });
      player2024Map.set(key, candidates);
    });
  });
}

const NAME_ALIASES = {
  "syed khaleel ahmed": "khaleel ahmed",
  "avanish aravelly": "avanish rao aravelly",
  "abhishek porel": "abishek porel",
  "rilee rossouw": "rr rossouw",
  "arnshin kulkarni": "arshin kulkarni",
  "lalit yadav": "lalit yadav looks on"
};

function normalizePlayerRole(value) {
  const role = String(value || "").toUpperCase().replace(/[^A-Z]/g, "");
  if (["BATTER", "BATSMAN"].includes(role)) return "BATTER";
  if (["WICKETKEEPER", "KEEPER", "WK"].includes(role)) return "WICKETKEEPER";
  if (role === "ALLROUNDER") return "ALLROUNDER";
  if (role === "BOWLER") return "BOWLER";
  return role;
}

function dateKey(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function resolvePreviousFranchise(player) {
  if (!player) return null;
  if (player.edition === "2026-mini" || player.catalogId != null || player.serialNumber != null) return null;
  if (player.previousFranchise) return player.previousFranchise;
  const rawName = player.name || player.playerName;
  if (!rawName) return null;
  const norm = normalizePlayerName(rawName);
  const alias = NAME_ALIASES[norm];
  let candidates = player2024Map.get(norm) || (alias ? player2024Map.get(alias) : null);

  if (!candidates) {
    const tokens = norm.split(" ");
    const matches = [];
    for (const [key, values] of player2024Map.entries()) {
      const keyTokens = key.split(" ");
      if (tokens[tokens.length - 1] === keyTokens[keyTokens.length - 1]) {
        const matchCount = tokens.filter(token => keyTokens.includes(token)).length;
        if (matchCount >= 2 || (tokens.length === 2 && matchCount === 2)) matches.push(...values);
      }
    }
    candidates = matches.length ? matches : null;
  }

  if (!candidates?.length) return null;
  let matches = [...candidates];
  const role = normalizePlayerRole(player.role || player.primaryRole);
  if (role) {
    const roleMatches = matches.filter(candidate => normalizePlayerRole(candidate.role) === role);
    if (roleMatches.length) matches = roleMatches;
    else if (matches.some(candidate => normalizePlayerRole(candidate.role))) return null;
  }

  const dob = dateKey(player.dateOfBirth);
  if (dob) {
    const knownDobMatches = matches.filter(candidate => dateKey(candidate.dateOfBirth));
    if (knownDobMatches.length) {
      const dobMatches = knownDobMatches.filter(candidate => dateKey(candidate.dateOfBirth) === dob);
      if (!dobMatches.length) return null;
      matches = dobMatches;
    }
  }

  return matches.length === 1 ? matches[0].franchise : null;
}

// RTM visibility diagnostics (read-only). Enable with ?rtmdebug=1 or localStorage.rtmDebug = "1".
// The latest snapshot is always available as window.__RTM_DEBUG__.
let lastRtmDebugKey = "";
function reportRtmGate(snapshot) {
  if (typeof window === "undefined") return;
  window.__RTM_DEBUG__ = snapshot;
  let on = false;
  try {
    on = window.location.search.includes("rtmdebug=1") || window.localStorage.getItem("rtmDebug") === "1";
  } catch { on = false; }
  if (!on) return;
  const key = JSON.stringify([snapshot.gate, snapshot.player, snapshot.currentBid, snapshot.rtmCardsRaw, snapshot.allTeamsCount, snapshot.leadingTeam]);
  if (key === lastRtmDebugKey) return;
  lastRtmDebugKey = key;
  console.info("[RTM debug]", snapshot);
}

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

const SOLD_CELEBRATION_MS = 3200;
const RTM_TIMER_SECONDS = 6;

const TEAM_SLOGANS = {
  RCB: "PLAY BOLD",
  MI: "AALA RE",
  CSK: "WHISTLE PODU",
  KKR: "KORBO LORBO JEETBO",
  GT: "AAVA DE",
  RR: "HALLA BOL",
  SRH: "ORANGE ARMY",
  LSG: "AB APNI BAARI HAI",
  PBKS: "SADDA PUNJAB",
  DC: "ROAR MACHA"
};

const TEAM_CONFETTI_COLORS = {
  RCB: ["#FFFFFF", "#CBD5E1"],
  MI:  ["#FFFFFF", "#CBD5E1"],
  CSK: ["#FFFFFF", "#CBD5E1"],
  KKR: ["#FFFFFF", "#CBD5E1"],
  GT:  ["#FFFFFF", "#CBD5E1"],
  RR:  ["#FFFFFF", "#CBD5E1"],
  SRH: ["#FFFFFF", "#CBD5E1"],
  LSG: ["#FFFFFF", "#CBD5E1"],
  PBKS:["#FFFFFF", "#CBD5E1"],
  DC:  ["#FFFFFF", "#CBD5E1"]
};

const CONFETTI_COLORS = ["#ffffff", "#e2e8f0", "#cbd5e1", "#94a3b8"];

const getFullscreenConfetti = (teamCode) => {
  const colors = (teamCode && TEAM_CONFETTI_COLORS[teamCode]) || CONFETTI_COLORS;
  const shapes = ["ribbon", "chip", "dot", "strip"];
  return Array.from({ length: 130 }, (_, i) => {
    const basePct = (i / 130) * 100;
    const jitter = ((i * 17) % 9) - 4.5;
    const leftPct = Math.max(0.5, Math.min(99.5, basePct + jitter));
    const delay = ((i * 11) % 26) * 0.1; // Staggered cascading waves 0s to 2.5s
    const duration = 2.2 + ((i * 7) % 14) * 0.1; // 2.2s to 3.5s fall duration
    const drift = (i % 2 === 0 ? 1 : -1) * (15 + ((i * 9) % 35));
    const rot = (i % 2 === 0 ? 1 : -1) * (360 + ((i * 47) % 720));
    const shape = shapes[i % shapes.length];
    const color = colors[i % colors.length];

    return {
      id: `conf-${i}`,
      shape,
      style: {
        left: `${leftPct.toFixed(1)}vw`,
        "--drift": `${drift}px`,
        "--rot": `${rot}deg`,
        "--dur": `${duration.toFixed(2)}s`,
        "--delay": `${delay.toFixed(2)}s`,
        background: color
      }
    };
  });
};

const getTeamConfetti = getFullscreenConfetti;

// Deterministic confetti layout fallback
const CONFETTI_PIECES = getTeamConfetti("None");

// Player.basePrice is stored in LAKHS in MongoDB (200 = ₹2 Cr).
// Live bids and team purses are stored in RUPEES.
const BASE_PRICE_LAKH_TO_RUPEES = 100000;
const basePriceLakhsToRupees = (value) => {
  const lakhs = Number(value);
  return Number.isFinite(lakhs) ? lakhs * BASE_PRICE_LAKH_TO_RUPEES : 0;
};
const basePriceLakhsToCrores = (value) => {
  const lakhs = Number(value);
  return Number.isFinite(lakhs) ? lakhs / 100 : 0;
};

const FRANCHISE_SQUAD_LIMIT = 25;
const RUPEES_PER_CRORE = 10000000;
const toCr = (rupees) => `₹${((Number(rupees) || 0) / RUPEES_PER_CRORE).toFixed(2)} Cr`;

function readRoomPreference(roomCode, name, fallback) {
  try {
    const saved = localStorage.getItem(`${name}_${roomCode}`);
    return saved === null ? fallback : saved;
  } catch { return fallback; }
}

let sharedAuctionAudioContext;
function getAuctionAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioContextType = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextType) return null;
  sharedAuctionAudioContext ||= new AudioContextType();
  return sharedAuctionAudioContext;
}

function playToneSequence(frequencies, volume, spacing = 0.14) {
  const ctx = getAuctionAudioContext();
  if (!ctx || ctx.state !== "running") return false;
  const safeVolume = Math.max(0, Math.min(1, Number(volume) || 0));
  frequencies.forEach((frequency, index) => {
    const start = ctx.currentTime + index * spacing;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(Math.max(0.0001, 0.18 * safeVolume), start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.17);
  });
  return true;
}

function playCountdownChime(volume) {
  return playToneSequence([1480, 1760, 1480], volume, 0.095);
}

// Next valid bid. This is the exact slab logic that handleTeamBid used inline
// (opening bid = base price, then +20L below 1 Cr, +50L below 10 Cr, +1 Cr above).
const getNextBidAmount = (currentBid, basePriceLakhs) => {
  const current = Number(currentBid);
  if (current === 0) return basePriceLakhsToRupees(basePriceLakhs);
  if (current < 10000000) return current + 2000000;
  if (current < 100000000) return current + 5000000;
  return current + 10000000;
};

const getBidStepLabel = (currentBid) => {
  const current = Number(currentBid);
  if (current === 0) return "Opening bid at base price";
  if (current < 10000000) return "Raises go up by ₹20 L";
  if (current < 100000000) return "Raises go up by ₹50 L";
  return "Raises go up by ₹1 Cr";
};

const isOverseasCountry = (country) => {
  const c = String(country || "india").trim().toLowerCase();
  return c !== "india" && c !== "ind";
};

const roleBucket = (p) => {
  const r = String(p?.role || p?.playingRole || p?.category || "").toLowerCase().replace(/[._]/g, " ");
  if (/keeper|wk|wicket/.test(r)) return "Wicketkeepers";
  if (/all.?round/.test(r)) return "All-rounders";
  if (/bowler|bowling|spinner|fast/.test(r)) return "Bowlers";
  if (/bat/.test(r)) return "Batters";
  return "Other";
};

const roleCounts = (squad) =>
  (Array.isArray(squad) ? squad : []).reduce((acc, p) => {
    const key = roleBucket(p);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});

const fmtClock = (id) => {
  const ms = Number(String(id).split("-")[0]);
  return Number.isFinite(ms) && ms > 1e12
    ? new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "";
};

const initialsOf = (name) =>
  String(name || "?").split(" ").filter(Boolean).map(w => w[0]).join("").slice(0, 2).toUpperCase();

// Real photo when it loads, initials when it does not. Resets whenever src changes,
// so one broken image can never hide the next player's photo.
function PlayerPhoto({ src, name, className = "" }) {
  const photoSources = [...new Set((Array.isArray(src) ? src : [src]).filter(value => typeof value === "string" && value.trim()).map(value => value.trim()))];
  const photoKey = `${normalizePlayerName(name)}|${photoSources.join("|")}`;
  const [imageState, setImageState] = useState({ key: photoKey, failed: false, loaded: false, index: 0 });
  const currentImageState = imageState.key === photoKey
    ? imageState
    : { key: photoKey, failed: false, loaded: false, index: 0 };
  const updateImageState = (updates) => setImageState(previous => ({
    ...(previous.key === photoKey ? previous : { key: photoKey, failed: false, loaded: false, index: 0 }),
    ...updates
  }));
  const activePhoto = photoSources[currentImageState.index];
  const handleImageError = (event) => {
    if (currentImageState.index + 1 < photoSources.length) {
      updateImageState({ index: currentImageState.index + 1, loaded: false });
      return;
    }
    updateImageState({ failed: true });
  };
  return (
    <div className={`ax-photo ${className} ${!currentImageState.loaded && activePhoto && !currentImageState.failed ? "is-loading" : ""}`}>
      {activePhoto && !currentImageState.failed ? (
        <>
          {!currentImageState.loaded && <div className="ax-photo-avatar-circle ax-photo-placeholder" aria-hidden="true"><span className="ax-photo-initials">{initialsOf(name)}</span></div>}
          <img src={activePhoto} alt={name} loading={/is-(spotlight|rtm|sold)/.test(className) ? "eager" : "lazy"} decoding="async" onLoad={() => updateImageState({ loaded: true })} onError={handleImageError} />
        </>
      ) : (
        <div className="ax-photo-avatar-circle">
          <span className="ax-photo-initials" aria-label={name}>{initialsOf(name)}</span>
        </div>
      )}
    </div>
  );
}

function TeamLogo({ code, logo, color, size = 32 }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [logo]);
  return (
    <span className="ax-logo" style={{ width: size, height: size, minWidth: size, maxWidth: size, maxHeight: size, "--team": color }}>
      {logo && !failed ? (
        <img
          src={logo}
          alt={code}
          width={size}
          height={size}
          decoding="async"
          onError={(e) => {
            const c = (code || "").toUpperCase();
            if (REMOTE_LOGOS[c] && e.currentTarget.src !== REMOTE_LOGOS[c]) {
              e.currentTarget.src = REMOTE_LOGOS[c];
            } else {
              setFailed(true);
            }
          }}
        />
      ) : (
        <b style={{ fontSize: Math.max(7, Math.round(size * 0.3)) }}>{String(code || "—").slice(0, 4)}</b>
      )}
    </span>
  );
}

// Slow-drifting, very low-opacity cricket line art behind the whole screen.
function AmbientBackdrop() {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" };
  return (
    <div className="ax-ambient" aria-hidden="true">
      <div className="ax-stadium-lights">
        <div className="ax-light-beam-1" />
        <div className="ax-light-beam-2" />
        <div className="ax-stadium-glow" />
      </div>
      <svg className="ax-amb ax-amb-ball" viewBox="0 0 100 100" {...common}>
        <circle cx="50" cy="50" r="44" /><path d="M18 24c16 12 16 40 0 52" /><path d="M82 24c-16 12-16 40 0 52" />
        <path d="M27 30l-6 2M27 42l-7 1M27 54l-7-1M27 66l-6-2" />
      </svg>
      <svg className="ax-amb ax-amb-bat" viewBox="0 0 60 170" {...common}>
        <path d="M24 4h12v42H24z" /><path d="M14 46h32l-3 112a5 5 0 0 1-5 5H22a5 5 0 0 1-5-5z" /><path d="M30 60v90" />
      </svg>
      <svg className="ax-amb ax-amb-wickets" viewBox="0 0 100 160" {...common}>
        <path d="M20 22v128M50 22v128M80 22v128" /><path d="M24 18h22M54 18h22" />
      </svg>
      <svg className="ax-amb ax-amb-helmet" viewBox="0 0 100 100" {...common}>
        <path d="M12 62a38 38 0 0 1 76 0v8H12z" /><path d="M12 70h76l-8 24H34z" /><path d="M34 94V74M50 94V70M66 94V74" />
      </svg>
    </div>
  );
}

function AuctionPage({ userTeam, roomCode, isHost, edition }) {
  const navigate = useNavigate();
  const [connectionStatus, setConnectionStatus] = useState(socket.connected ? "connected" : "connecting");
  useEffect(() => {
    const connected = () => setConnectionStatus("connected");
    const disconnected = () => setConnectionStatus("disconnected");
    const reconnecting = () => setConnectionStatus("connecting");
    socket.on("connect", connected);
    socket.on("disconnect", disconnected);
    socket.io.on("reconnect_attempt", reconnecting);
    return () => {
      socket.off("connect", connected);
      socket.off("disconnect", disconnected);
      socket.io.off("reconnect_attempt", reconnecting);
    };
  }, []);
  const renderPerfRef = useRef({
    windowStartedAt: performance.now(),
    renderCount: 0,
    totalRenderCount: 0,
    countdownCommits: [],
    countdownRenderDeltas: []
  });
  renderPerfRef.current.renderCount += 1;
  renderPerfRef.current.totalRenderCount += 1;

  const [currentPlayer, setCurrentPlayer] = useState(null);
  const [auctionComplete, setAuctionComplete] = useState(false);
  const [showCompletion, setShowCompletion] = useState(false);
  const [currentBid, setCurrentBid] = useState(0);
  const [leadingTeam, setLeadingTeam] = useState("None");
  const [timerBoundary, setTimerBoundary] = useState(6);
  const timeLeftRef = useRef(6);
  const [bidTimerLimit, setBidTimerLimit] = useState(() => {
    const saved = Number(readRoomPreference(roomCode, "timerLimit", 6));
    return [5, 6, 10].includes(saved) ? saved : 6;
  });
  const [isPaused, setIsPaused] = useState(false);
  const [activeManagersCount, setActiveManagersCount] = useState(1);
  const [isAllTeamsOpen, setIsAllTeamsOpen] = useState(false);
  const [isSetDropdownOpen, setIsSetDropdownOpen] = useState(false);
  const [expandedSetCode, setExpandedSetCode] = useState(null);
  const [isCompletedSetsOpen, setIsCompletedSetsOpen] = useState(false);
  const [completedSearch, setCompletedSearch] = useState("");
  const [completedStatusFilter, setCompletedStatusFilter] = useState("ALL");
  const [allTeamsData, setAllTeamsData] = useState([]);
  const [backendPlayersPool, setBackendPlayersPool] = useState([]);
  const [playerRecordsByName, setPlayerRecordsByName] = useState({});
  const [soldBanner, setSoldBanner] = useState(null);
  const [currentSet, setCurrentSet] = useState("");
  const [highestBid, setHighestBid] = useState(0);
  const [highestPlayer, setHighestPlayer] = useState("");
  const [acceleratedMode, setAcceleratedMode] = useState(false);
  const [bidAnimKey, setBidAnimKey] = useState(0);
  const [playingXI, setPlayingXI] = useState([]);
  const [connectedManagersList, setConnectedManagersList] = useState([]);
  const [isHostOnline, setIsHostOnline] = useState(true);
  const [unsoldCount, setUnsoldCount] = useState(0);
  const [soldCount, setSoldCount] = useState(0);
  const [showDevModal, setShowDevModal] = useState(false);
  // Presentation-only state for the redesigned layout
  const [activeView, setActiveView] = useState("live");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isBoardOpen, setIsBoardOpen] = useState(false);
  const [isFranchiseOpen, setIsFranchiseOpen] = useState(false);
  const [isSideCollapsed, setIsSideCollapsed] = useState(false);
  const [isIntelOpen, setIsIntelOpen] = useState(false);
  const [selectedSquadTeam, setSelectedSquadTeam] = useState("");
  const [unsoldBanner, setUnsoldBanner] = useState(null);
  const [arenaError, setArenaError] = useState("");
  const [rtmOpportunity, setRtmOpportunity] = useState(null);
  const [isSubmittingRTM, setIsSubmittingRTM] = useState(false);
  const [thinkTimeUsedTeams, setThinkTimeUsedTeams] = useState([]);
  const [isRequestingThinkTime, setIsRequestingThinkTime] = useState(false);
  const [isForcingUnsold, setIsForcingUnsold] = useState(false);
  const [thinkTimeMessage, setThinkTimeMessage] = useState("");
  const [thinkTimeSeconds, setThinkTimeSeconds] = useState(6);
  const [counterBidInput, setCounterBidInput] = useState("");
  const squadForRatings = [
    ...(allTeamsData.find(team => team.teamName === userTeam)?.squad || []),
    ...(allTeamsData.find(team => team.teamName === (selectedSquadTeam || userTeam))?.squad || [])
  ];
  const { ratingFor: ratingForSquad } = usePlayerRatings(squadForRatings);
  const { ratingFor: ratingForSold } = usePlayerRatings(soldBanner?.player ? [soldBanner.player] : []);

  useEffect(() => {
    setThinkTimeUsedTeams([]);
    setThinkTimeMessage("");
    setIsRequestingThinkTime(false);
    setThinkTimeSeconds(6);
  }, [currentPlayer?._id, currentPlayer?.id]);

  const [activeBottomTab, setActiveBottomTab] = useState("feed");
  const [liveFeed, setLiveFeed] = useState([]);
  const [chatMessage, setChatMessage] = useState("");
  const [isSoundMuted, setIsSoundMuted] = useState(() => readRoomPreference(roomCode, "auctionMuted", "false") === "true");
  const [audioVolume, setAudioVolume] = useState(() => Math.max(0, Math.min(1, Number(readRoomPreference(roomCode, "auctionVolume", 1)) || 0)));
  const [countdownSoundEnabled, setCountdownSoundEnabled] = useState(() => readRoomPreference(roomCode, "countdownSoundEnabled", "true") !== "false");
  const [celebrationSoundEnabled, setCelebrationSoundEnabled] = useState(() => readRoomPreference(roomCode, "celebrationSoundEnabled", "true") !== "false");
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const soldAnthemRef = useRef(null);
  const playedSoldAnthemRef = useRef(null);

  const myManagerName = (() => {
    try {
      return localStorage.getItem("ipl_manager_name") || "Manager";
    } catch {
      return "Manager";
    }
  })();

  const [managerNamesByTeam, setManagerNamesByTeam] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`roomManagers_${roomCode}`) || "{}");
      if (userTeam) saved[userTeam] = myManagerName;
      return saved;
    } catch {
      return userTeam ? { [userTeam]: myManagerName } : {};
    }
  });

  const [completedLogs, setCompletedLogs] = useState(() => {
    try {
      const saved = localStorage.getItem(`completedLogs_${roomCode}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const animationRef = useRef(null);
  const containerRef = useRef(null);
  const transitionLockRef = useRef(false);
  const highestBidRef = useRef(0);
  const transitionTimeoutRef = useRef(null);
  const lastLoggedBidRef = useRef("");
  const feedEndRef = useRef(null);
  const initialArenaReadyRef = useRef("");
  const auctionSnapshotRef = useRef({ roomId: "", revision: -1 });
  const unsoldTimeoutRef = useRef(null);
  const playerRecordsRef = useRef({});
  playerRecordsRef.current = playerRecordsByName;
  const rtmResolutionRef = useRef(null);

  const rtmOpportunityRef = useRef(null);
  rtmOpportunityRef.current = rtmOpportunity;
  const loggedRtmPhasesRef = useRef(new Set());
  const soundSettingsRef = useRef({ volume: audioVolume, isMuted: isSoundMuted, countdownSoundEnabled, celebrationSoundEnabled });
  soundSettingsRef.current = { volume: audioVolume, isMuted: isSoundMuted, countdownSoundEnabled, celebrationSoundEnabled };
  const processedCelebrationsRef = useRef(new Set());
  const playedCountdownChimesRef = useRef(new Set());
  const pendingBidRenderRef = useRef([]);
  const pendingTimerRenderRef = useRef(null);

  const updateAuctionTimer = useCallback((values) => {
    const previousTimeLeft = timeLeftRef.current;
    const nextTimer = publishAuctionTimer(roomCode, values);
    timeLeftRef.current = nextTimer.timeLeft;
    // The page only needs to re-render when the countdown crosses an action
    // boundary. Ordinary second-by-second display changes stay in AuctionTimer.
    if (nextTimer.timeLeft === 0 || previousTimeLeft === 0) {
      setTimerBoundary(previous => previous === nextTimer.timeLeft ? previous : nextTimer.timeLeft);
    }
    return nextTimer;
  }, [roomCode]);

  const reportCountdownCommit = useCallback((timer) => {
    if (!import.meta.env.DEV) return;
    const pendingTimer = pendingTimerRenderRef.current;
    if (!pendingTimer || pendingTimer.timeLeft !== timer.timeLeft) return;
    renderPerfRef.current.countdownCommits.push(performance.now() - pendingTimer.receivedAt);
    renderPerfRef.current.countdownRenderDeltas.push(
      renderPerfRef.current.totalRenderCount - pendingTimer.renderCountAtReceive
    );
    pendingTimerRenderRef.current = null;
  }, []);

  const stateRef = useRef({
    leadingTeam: "None",
    isHost: false,
    currentBid: 0,
    currentPlayer: null,
    connectedManagersList: [],
    isHostOnline: true,
    userTeam,
    acceleratedMode,
    currentSet,
    bidTimerLimit: 6
  });

  useLayoutEffect(() => {
    if (!import.meta.env.DEV) return;

    const pendingBids = pendingBidRenderRef.current;
    const bidIndex = pendingBids.findIndex(item =>
      item.newBid === Number(currentBid) && item.teamName === leadingTeam
    );
    if (bidIndex !== -1) {
      const [bid] = pendingBids.splice(bidIndex, 1);
      console.info("[PERF][bid-client-render]", {
        roomId: roomCode,
        teamName: bid.teamName,
        newBid: bid.newBid,
        broadcastReceivedAtEpochMs: bid.receivedAtEpochMs,
        broadcastToReactCommitMs: Number((performance.now() - bid.receivedAt).toFixed(2))
      });
    }

  }, [currentBid, leadingTeam, roomCode]);

  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    const report = () => {
      const now = performance.now();
      const perf = renderPerfRef.current;
      const elapsedSeconds = Math.max(0.001, (now - perf.windowStartedAt) / 1000);
      const sortedCountdown = [...perf.countdownCommits].sort((a, b) => a - b);
      console.info("[PERF][auction-render-window]", {
        roomId: roomCode,
        windowSeconds: Number(elapsedSeconds.toFixed(1)),
        renders: perf.renderCount,
        rendersPerSecond: Number((perf.renderCount / elapsedSeconds).toFixed(2)),
        countdownCommits: sortedCountdown.length,
        countdownCommitP95Ms: sortedCountdown.length
          ? Number(sortedCountdown[Math.min(sortedCountdown.length - 1, Math.ceil(sortedCountdown.length * 0.95) - 1)].toFixed(2))
          : null,
        averageRendersPerCountdownCommit: perf.countdownRenderDeltas.length
          ? Number((perf.countdownRenderDeltas.reduce((sum, value) => sum + value, 0) / perf.countdownRenderDeltas.length).toFixed(2))
          : null
      });
      perf.windowStartedAt = now;
      perf.renderCount = 0;
      perf.countdownCommits = [];
      perf.countdownRenderDeltas = [];
    };
    const intervalId = setInterval(report, 15000);
    return () => clearInterval(intervalId);
  }, [roomCode]);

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

  useEffect(() => {
    try {
      localStorage.setItem(`auctionMuted_${roomCode}`, String(isSoundMuted));
      localStorage.setItem(`auctionVolume_${roomCode}`, String(audioVolume));
      localStorage.setItem(`countdownSoundEnabled_${roomCode}`, String(countdownSoundEnabled));
      localStorage.setItem(`celebrationSoundEnabled_${roomCode}`, String(celebrationSoundEnabled));
    } catch { /* browser storage may be unavailable */ }
  }, [roomCode, isSoundMuted, audioVolume, countdownSoundEnabled, celebrationSoundEnabled]);

  const handleEnableAudio = async () => {
    const context = getAuctionAudioContext();
    if (!context) {
      setAudioUnlocked(true);
      return;
    }
    try {
      await context.resume();
      setAudioUnlocked(context.state === "running");
    } catch { setAudioUnlocked(false); }
  };

  useEffect(() => {
    const eventKey = soldBanner?.anthemEventKey;
    if (!eventKey) {
      playedSoldAnthemRef.current = null;
      return undefined;
    }
    if (playedSoldAnthemRef.current === eventKey) return undefined;
    if (isSoundMuted || !celebrationSoundEnabled || !audioUnlocked) return undefined;
    if (!eventKey.startsWith(`${roomCode}|`) || typeof Audio === "undefined") return undefined;

    const source = getTeamAnthemSource(soldBanner.team);
    if (!source) return undefined;

    const audio = new Audio(source);
    audio.loop = false;
    audio.preload = "auto";
    audio.volume = Math.max(0, Math.min(1, Number(audioVolume) || 0));
    soldAnthemRef.current = audio;

    const stop = () => {
      if (soldAnthemRef.current === audio) soldAnthemRef.current = null;
      audio.pause();
      try { audio.currentTime = 0; } catch {}
      audio.removeAttribute("src");
      audio.load();
    };

    // Defer playback one task so React StrictMode's development-only effect
    // check cancels its first setup before sound starts.
    const startTimer = window.setTimeout(() => {
      if (soldAnthemRef.current !== audio) return;
      playedSoldAnthemRef.current = eventKey;
      audio.play().catch(stop);
    }, 0);
    audio.addEventListener("error", stop, { once: true });
    audio.addEventListener("ended", stop, { once: true });
    return () => {
      window.clearTimeout(startTimer);
      stop();
    };
  }, [soldBanner?.anthemEventKey, soldBanner?.team, roomCode, isSoundMuted, celebrationSoundEnabled, audioUnlocked]);

  useEffect(() => {
    if (soldAnthemRef.current) {
      soldAnthemRef.current.volume = Math.max(0, Math.min(1, Number(audioVolume) || 0));
    }
  }, [audioVolume]);

  const broadcastMyIdentity = useCallback(() => {
    if (!roomCode || !userTeam) return;
    socket.emit("triggerBanner", {
      roomId: roomCode,
      syncManager: { teamCode: userTeam, managerName: myManagerName }
    });
  }, [roomCode, userTeam, myManagerName]);

  const handleChangeTimerLimit = (newSeconds) => {
    if (!isHost) return;
    const val = [5, 6, 10].includes(Number(newSeconds)) ? Number(newSeconds) : 6;
    socket.emit("setTimerLimit", { roomId: roomCode, limit: val }, response => {
      if (!response?.success) {
        setLiveFeed(prev => [...prev.slice(-60), { id: `${Date.now()}-timer-error`, type: "system", text: response?.message || "Timer setting could not be saved." }]);
        return;
      }
      setBidTimerLimit(val);
      try { localStorage.setItem(`timerLimit_${roomCode}`, String(val)); } catch {}
      setLiveFeed(prev => [...prev.slice(-60), { id: `${Date.now()}-timer`, type: "system", text: `⚡ ${myManagerName} set the next bid timer to ${val}s` }]);
    });
  };

  // Fetch only this room's actual auction queue. Do not fall back to the
  // global /players catalogue because it can contain retained players and
  // omit custom-released players that belong to this room.
  const fetchRoomPlayersPool = useCallback(async () => {
    if (!roomCode) {
      setBackendPlayersPool([]);
      return;
    }

    try {
      const res = await api.get(`/pool/${roomCode}`);
      const list = Array.isArray(res.data)
        ? res.data
        : (Array.isArray(res.data?.players) ? res.data.players : []);

      if (list.length > 0) {
        setBackendPlayersPool(list);
      } else {
        console.warn(`[Auction Roadmap] Room ${roomCode} returned an empty player queue.`);
        setBackendPlayersPool([]);
      }
    } catch (error) {
      console.error(
        `[Auction Roadmap] Could not load the player queue for room ${roomCode}:`,
        error.response?.data || error.message
      );
      setBackendPlayersPool([]);
    }
  }, [roomCode]);

  // Fetch the enriched player records separately so the live auction player
  // can display careerStats even when the room-specific current-player
  // endpoint returns only the base Player document.
  useEffect(() => {
    let isActive = true;

    const fetchPlayerCareerRecords = async () => {
      try {
        const res = await api.get("/players");
        const list = Array.isArray(res.data)
          ? res.data
          : (Array.isArray(res.data?.players) ? res.data.players : []);

        const recordsByName = {};
        list.forEach((record) => {
          const name = normalizePlayerName(record?.name || record?.playerName);

          if (name) recordsByName[name] = record;
        });

        if (isActive) setPlayerRecordsByName(recordsByName);
      } catch (error) {
        console.error(
          "Could not load player career statistics:",
          error.response?.data || error.message
        );
      }
    };

    fetchPlayerCareerRecords();

    return () => {
      isActive = false;
    };
  }, []);

  const SET_METADATA = {
    CR1: "Custom Released Marquee Players",
    M1: "Marquee Set 1",
    M2: "Marquee Set 2",
    BA1: "Capped Batters 1",
    AL1: "Capped All-Rounders 1",
    WK1: "Capped Wicketkeepers 1",
    FA1: "Capped Fast Bowlers 1",
    SP1: "Capped Spinners 1",
    UBA1: "Uncapped Batters 1",
    UAL1: "Uncapped All-Rounders 1",
    UWK1: "Uncapped Wicketkeepers 1",
    UFA1: "Uncapped Fast Bowlers 1",
    USP1: "Uncapped Spinners 1",
    BA2: "Capped Batters 2",
    AL2: "Capped All-Rounders 2",
    WK2: "Capped Wicketkeepers 2",
    FA2: "Capped Fast Bowlers 2",
    SP2: "Capped Spinners 2",
    UBA2: "Uncapped Batters 2",
    UAL2: "Uncapped All-Rounders 2",
    UWK2: "Uncapped Wicketkeepers 2",
    UFA2: "Uncapped Fast Bowlers 2",
    USP2: "Uncapped Spinners 2",
    BA3: "Capped Batters 3",
    AL3: "Capped All-Rounders 3",
    WK3: "Capped Wicketkeepers 3",
    FA3: "Capped Fast Bowlers 3",
    SP3: "Capped Spinners 3",
    ACC: "Accelerated Round"
  };

  // Set roadmap is generated directly from the room's actual player queue in backendPlayersPool
  const buildRoadmap = () => {
    if (!Array.isArray(backendPlayersPool) || backendPlayersPool.length === 0) {
      return { items: [], liveIdx: -1, remainingSets: 0, totalSets: 0 };
    }

    const liveSetRaw = String(currentPlayer?.setName || currentSet || "").trim().toUpperCase();
    const liveCode = liveSetRaw.split(":")[0].trim();

    // Group players by set in the exact order they appear in the queue
    const setsMap = new Map();
    backendPlayersPool.forEach((p, idx) => {
      if (!p?.setName) return;
      const rawSet = String(p.setName).trim();
      const code = rawSet.split(":")[0].trim().toUpperCase();
      if (!setsMap.has(code)) {
        const fallbackName = rawSet.includes(":") ? rawSet.split(":").slice(1).join(":").trim() : `Set ${code}`;
        setsMap.set(code, {
          code,
          name: SET_METADATA[code] || fallbackName,
          setNumber: p.setNumber !== undefined && p.setNumber !== null ? Number(p.setNumber) : 9999,
          players: [],
          firstAppearanceIdx: idx
        });
      }
      setsMap.get(code).players.push(p);
    });

    // Sort sets by setNumber, preserving room queue order
    const sortedSets = Array.from(setsMap.values()).sort((a, b) => {
      if (a.setNumber !== b.setNumber) return a.setNumber - b.setNumber;
      return a.firstAppearanceIdx - b.firstAppearanceIdx;
    });

    const liveIdx = sortedSets.findIndex(s => s.code === liveCode);

    const items = sortedSets.map((s, idx) => {
      const total = s.players.length;
      const soldCount = s.players.filter(p => String(p.status).toUpperCase() === "SOLD").length;
      const unsoldCount = s.players.filter(p => String(p.status).toUpperCase() === "UNSOLD").length;
      const liveCount = s.players.filter(p => String(p.status).toUpperCase() === "LIVE").length;
      const upcomingCount = s.players.filter(p => ["", "UPCOMING"].includes(String(p.status || "UPCOMING").toUpperCase())).length;
      const isAllAdjudicated = (soldCount + unsoldCount) === total && total > 0;
      const isCurrentSet = (liveIdx >= 0 && idx === liveIdx) || s.code === liveCode || s.players.some(p => String(p.status).toUpperCase() === "LIVE" || (currentPlayer && String(p._id) === String(currentPlayer._id)));

      let status = "UPCOMING";
      if (isCurrentSet) {
        status = "CURRENT SET";
      } else if (isAllAdjudicated || (liveIdx >= 0 && idx < liveIdx)) {
        status = "COMPLETED";
      }

      return {
        code: s.code,
        name: s.name,
        count: total,
        soldCount,
        unsoldCount,
        liveCount,
        upcomingCount,
        remainingCount: liveCount + upcomingCount,
        status, // "CURRENT SET" | "UPCOMING" | "COMPLETED"
        players: s.players
      };
    });

    const remainingSets = items.filter(s => s.status !== "COMPLETED").length;
    return { items, liveIdx, remainingSets, totalSets: items.length };
  };

  const { items: roadmap, liveIdx: liveSetIdx, remainingSets: setsRemainingCount, totalSets: setsTotalCount } = buildRoadmap();

  // Players for each set come directly from the room's MongoDB queue data
  const getPlayersForSet = (setCode) => {
    const cleanCode = String(setCode || "").trim().toUpperCase();
    const setObj = roadmap.find(s => s.code === cleanCode);
    const rawList = setObj?.players || backendPlayersPool.filter(p => String(p?.setName || "").split(":")[0].trim().toUpperCase() === cleanCode);

    return rawList.map(p => {
      const st = String(p.status || "UPCOMING").toUpperCase();
      return {
        _id: p._id,
        name: p.name || p.playerName,
        role: p.role || "Player",
        country: getShortCountry(p.country),
        // Keep the backend value in lakhs; the renderer formats it once.
        basePrice: p.basePrice,
        status: st,
        winningTeam: p.winningTeam || p.team || ""
      };
    }).filter(p => p.name);
  };

  const normalizedCompletedLogs = completedLogs.filter(log => {
    const q = completedSearch.trim().toLowerCase();
    const matchesSearch = !q || `${log.player || ""} ${log.team || ""} ${log.set || ""}`.toLowerCase().includes(q);
    const matchesStatus = completedStatusFilter === "ALL" || log.status === completedStatusFilter;
    return matchesSearch && matchesStatus;
  });

  const groupedCompletedLogs = normalizedCompletedLogs.reduce((acc, log) => {
    const setKey = log.set || "Unknown Set";
    if (!acc[setKey]) acc[setKey] = [];
    acc[setKey].push(log);
    return acc;
  }, {});

  const getFlagEmoji = (country) => {
    if (!country) return "🏏";
    const c = country.toLowerCase();
    if (c.includes("india") || c === "ind") return "🇮🇳";
    if (c.includes("australia") || c === "aus") return "🇦🇺";
    if (c.includes("england") || c === "eng") return "🏴󠁧󠁢󠁥󠁮󠁧󠁿";
    if (c.includes("south africa") || c === "sa") return "🇿🇦";
    if (c.includes("new zealand") || c === "nz") return "🇳🇿";
    if (c.includes("west indies") || c === "wi") return "🌴";
    if (c.includes("sri lanka") || c === "sl") return "🇱🇰";
    if (c.includes("afghanistan") || c === "afg") return "🇦🇫";
    if (c.includes("bangladesh") || c === "ban") return "🇧🇩";
    if (c.includes("zimbabwe") || c === "zim") return "🇿🇼";
    return "🏏";
  };

  const getShortCountry = (country) => {
    if (!country) return "IND";
    const c = country.toLowerCase();
    if (c.includes("india")) return "IND";
    if (c.includes("australia")) return "AUS";
    if (c.includes("england")) return "ENG";
    if (c.includes("south africa")) return "SA";
    if (c.includes("new zealand")) return "NZ";
    if (c.includes("west indies")) return "WI";
    if (c.includes("sri lanka")) return "SL";
    if (c.includes("afghanistan")) return "AFG";
    if (c.includes("bangladesh")) return "BAN";
    if (c.includes("zimbabwe")) return "ZIM";
    return country.slice(0, 3).toUpperCase();
  };

  const teamThemes = {
    RCB: { primary: "#E11D48", short: "Bangalore", name: "Royal Challengers Bengaluru", logo: "/logos/rcb.png" },
    MI: { primary: "#005DA0", short: "Mumbai", name: "Mumbai Indians", logo: "/logos/mi.png" },
    CSK: { primary: "#F59E0B", short: "Chennai", name: "Chennai Super Kings", logo: "/logos/csk.png" },
    KKR: { primary: "#6D28D9", short: "Kolkata", name: "Kolkata Knight Riders", logo: "/logos/kkr.png" },
    GT: { primary: "#0284C7", short: "Gujarat", name: "Gujarat Titans", logo: "/logos/gt.png" },
    RR: { primary: "#DB2777", short: "Rajasthan", name: "Rajasthan Royals", logo: "/logos/rr.png" },
    SRH: { primary: "#EA580C", short: "Hyderabad", name: "Sunrisers Hyderabad", logo: "/logos/srh.png" },
    LSG: { primary: "#06B6D4", short: "Lucknow", name: "Lucknow Super Giants", logo: "/logos/lsg.png" },
    PBKS: { primary: "#DC2626", short: "Punjab", name: "Punjab Kings", logo: "/logos/pbks.png" },
    DC: { primary: "#2563EB", short: "Delhi", name: "Delhi Capitals", logo: "/logos/dc.png" },
    None: { primary: "#334155", short: "None", name: "Awaiting Bids", logo: null }
  };

  useEffect(() => {
    if (currentBid > 0 && leadingTeam !== "None" && currentPlayer) {
      const pName = currentPlayer.name || currentPlayer.playerName || "Player";
      const sig = `${pName}-${leadingTeam}-${currentBid}`;
      if (lastLoggedBidRef.current !== sig) {
        lastLoggedBidRef.current = sig;
        const theme = teamThemes[leadingTeam] || teamThemes.None;
        const mgr = leadingTeam === userTeam
          ? myManagerName
          : (managerNamesByTeam[leadingTeam] || theme.short || leadingTeam);
        setLiveFeed(prev => [
          ...prev.slice(-60),
          {
            id: `${Date.now()}-${Math.random()}`,
            type: "bid",
            team: leadingTeam,
            teamShort: mgr,
            color: theme.primary,
            amountCr: (currentBid / 10000000).toFixed(2),
            player: pName
          }
        ]);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentBid, leadingTeam, currentPlayer, managerNamesByTeam]);

  useEffect(() => {
    if (feedEndRef.current) {
      feedEndRef.current.scrollTop = feedEndRef.current.scrollHeight;
    }
  }, [liveFeed]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeFromUrl = params.get("room");
    if (codeFromUrl && !roomCode) {
      socket.emit("joinRoom", { roomId: codeFromUrl, teamName: userTeam, isHost, managerName: myManagerName, sessionToken: sessionStorage.getItem("ipl_session_token") || "" });
    }
  }, [roomCode, userTeam, isHost, myManagerName]);

  useEffect(() => {
    stateRef.current = { leadingTeam, isHost, currentBid, currentPlayer, connectedManagersList, isHostOnline, userTeam, acceleratedMode, currentSet, bidTimerLimit };
  }, [leadingTeam, isHost, currentBid, currentPlayer, connectedManagersList, isHostOnline, userTeam, acceleratedMode, currentSet, bidTimerLimit]);

  useEffect(() => {
    setBidAnimKey(prev => prev + 1);
  }, [currentBid]);

  useEffect(() => {
    try {
      const savedXI = localStorage.getItem(`playingXI_${roomCode}_${userTeam}`);
      if (savedXI) {
        setPlayingXI(Array.isArray(JSON.parse(savedXI)) ? JSON.parse(savedXI) : []);
      } else {
        setPlayingXI([]);
      }
    } catch {
      setPlayingXI([]);
    }
  }, [userTeam, roomCode]);

  const togglePlayingXI = (player) => {
    const normalizedPlayer = {
      ...player,
      playerName: player?.playerName || player?.name || player?.fullName || "Unknown player",
      role: player?.role || player?.playingRole || player?.category || "Player",
      country: player?.country || player?.nationality || "India"
    };
    const safeXI = (Array.isArray(playingXI) ? playingXI : []).map(p => ({
      ...p,
      playerName: p?.playerName || p?.name || p?.fullName || "Unknown player",
      country: p?.country || p?.nationality || "India"
    }));
    const isAlreadyIn = safeXI.some(p => p?.playerName === normalizedPlayer.playerName);
    let newXI;
    if (isAlreadyIn) {
      newXI = safeXI.filter(p => p?.playerName !== player?.playerName);
    } else {
      if (safeXI.length >= 11) {
        alert("Playing XI is full! Bench a player first.");
        return;
      }
      const isOverseas = normalizedPlayer.country.toLowerCase() !== "india";
      if (isOverseas) {
        const overseasCount = safeXI.filter(p => p?.country && p.country.toLowerCase() !== "india").length;
        if (overseasCount >= 4) {
          alert("IPL RULE: Max 4 overseas players!");
          return;
        }
      }
      newXI = [...safeXI, normalizedPlayer];
    }
    setPlayingXI(newXI);
    try {
      localStorage.setItem(`playingXI_${roomCode}_${userTeam}`, JSON.stringify(newXI));
    } catch (e) {
      console.warn("Could not save Playing XI", e);
    }
  };

  useEffect(() => {
    let identityTimer;
    const joinRoomAgain = () => {
      if (roomCode && socket.connected) {
        socket.emit("joinRoom", { roomId: roomCode, teamName: userTeam, isHost, managerName: myManagerName, sessionToken: sessionStorage.getItem("ipl_session_token") || "" });
        clearTimeout(identityTimer);
        identityTimer = setTimeout(broadcastMyIdentity, 250);
      }
    };
    joinRoomAgain();
    socket.on("connect", joinRoomAgain);
    return () => {
      socket.off("connect", joinRoomAgain);
      clearTimeout(identityTimer);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [roomCode, userTeam, isHost, myManagerName, broadcastMyIdentity]);

  const fetchAllTeams = useCallback(async () => {
    try {
      const res = await api.get(`/teams/${encodeURIComponent(roomCode)}/auction-summary`);
      const payload = res.data;
      const teams = Array.isArray(payload) ? payload : (Array.isArray(payload?.teams) ? payload.teams : (Array.isArray(payload?.data) ? payload.data : []));
      if (teams.length > 0) setAllTeamsData(teams);
      const totalPlayers = teams.reduce((sum, team) => sum + (Array.isArray(team.squad) ? team.squad.length : 0), 0);
      setSoldCount(previous => Math.max(previous, totalPlayers));
    } catch (error) {
      console.error("Could not refresh room teams:", error.response?.data || error.message);
    }
  }, [roomCode]);

  useEffect(() => {
    const refreshTeamSummary = () => fetchAllTeams();
    socket.on('connect', refreshTeamSummary);
    socket.on('tradeUpdated', refreshTeamSummary);
    return () => {
      socket.off('connect', refreshTeamSummary);
      socket.off('tradeUpdated', refreshTeamSummary);
    };
  }, [fetchAllTeams]);

  const fetchCurrentSet = useCallback(async () => {
    try {
      const res = await api.get(`/current-set/${roomCode}`);
      setCurrentSet(res.data.setName);
    } catch (e) {
      console.error(e);
    }
  }, [roomCode]);

  const initializeNewPlayer = useCallback((playerData) => {
    if (!playerData) return;
    transitionLockRef.current = false;
    if (loggedRtmPhasesRef.current) {
      loggedRtmPhasesRef.current.clear();
    }
    setAuctionComplete(false);
    setRtmOpportunity(null);
    setIsSubmittingRTM(false);
    setCounterBidInput("");
    setCurrentPlayer(playerData);
    if (playerData?.setName) setCurrentSet(playerData.setName);
    setCurrentBid(0);
    setLeadingTeam("None");
    const configuredLimit = [5, 6, 10].includes(Number(stateRef.current.bidTimerLimit)) ? Number(stateRef.current.bidTimerLimit) : 6;
    updateAuctionTimer({ timeLeft: configuredLimit, timerLimit: configuredLimit, deadlineAt: null });

    stateRef.current.currentBid = 0;
    stateRef.current.leadingTeam = "None";
    stateRef.current.currentPlayer = playerData;

  }, [updateAuctionTimer]);

  const fetchCurrentPlayer = useCallback(async () => {
    try {
      const res = await api.get(`/current/${roomCode}`);
      setAuctionComplete(false);
      setArenaError("");
      if (auctionSnapshotRef.current.roomId !== roomCode || auctionSnapshotRef.current.revision < 0) initializeNewPlayer(res.data);
      const preparedPlayerId = String(res.data?._id || res.data?.id || "");
      // The initial server clock is held until an Arena client has received
      // and rendered the prepared first player.  Later fetches are harmless
      // but are deduplicated locally.
      if (preparedPlayerId && initialArenaReadyRef.current !== preparedPlayerId) {
        initialArenaReadyRef.current = preparedPlayerId;
        socket.emit("arenaReady", { roomId: roomCode, playerId: preparedPlayerId });
      }
      if (auctionSnapshotRef.current.roomId === roomCode && auctionSnapshotRef.current.revision >= 0) return;
      if (res.data?.rtmState?.active) {
        setRtmOpportunity(res.data.rtmState);
      } else {
        setRtmOpportunity(null);
      }
    } catch (error) {
      if (auctionSnapshotRef.current.roomId === roomCode && auctionSnapshotRef.current.revision >= 0) return;
      const message = error.response?.data?.message || error.message || "";
      if (error.response?.status === 404 && /auction completed/i.test(message)) {
        setAuctionComplete(true);
      } else if (/retention must be finalized/i.test(message)) {
        setArenaError("Mega auction retention is not finalized yet. All 10 franchises must complete retention and the host must finalize before entering the live bidding arena.");
        setAuctionComplete(false);
      } else {
        console.error("Could not load current player:", error.response?.data || error.message);
        setAuctionComplete(false);
      }
    }
  }, [roomCode, initializeNewPlayer]);

  const fetchAuctionMode = useCallback(async () => {
    try {
      const res = await api.get(`/mode/${roomCode}`);
      setAcceleratedMode(res.data.acceleratedMode);
    } catch (e) {
      console.error(e);
    }
  }, [roomCode]);

  useEffect(() => {
    if (!roomCode) return undefined;
    fetchRoomPlayersPool();
    // Auction and trade socket events keep the summary fresh. This slower
    // refresh is a recovery fallback for updates made by another room tool.
    const intervalId = setInterval(fetchAllTeams, 30000);
    return () => clearInterval(intervalId);
  }, [roomCode, fetchAllTeams, fetchRoomPlayersPool]);

  const playHammerSound = () => {
    if (soundSettingsRef.current.isMuted) return;
    try {
      const ctx = getAuctionAudioContext();
      if (!ctx || ctx.state !== "running") return;
      const strike = (d) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.connect(g);
        g.connect(ctx.destination);
        o.frequency.setValueAtTime(140, ctx.currentTime + d);
        o.frequency.exponentialRampToValueAtTime(20, ctx.currentTime + d + 0.15);
        g.gain.setValueAtTime(1, ctx.currentTime + d);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + d + 0.15);
        o.start(ctx.currentTime + d);
        o.stop(ctx.currentTime + d + 0.16);
      };
      strike(0);
      strike(0.1);
    } catch (e) {
      console.error(e);
    }
  };

  const handleUnsold = useCallback(async (isFallback = false) => {
    const { isHost, currentPlayer } = stateRef.current;
    if (!isHost && !isFallback) return;
    if (transitionLockRef.current) return;

    transitionLockRef.current = true;
    try {
      const res = await api.post("/unsold", {
        roomId: roomCode,
        playerId: currentPlayer?._id || currentPlayer?.id
      });
      if (res.data?.soldCount !== undefined) setSoldCount(Number(res.data.soldCount));
      if (res.data?.unsoldCount !== undefined) setUnsoldCount(Number(res.data.unsoldCount));
    } catch (error) {
      transitionLockRef.current = false;
      console.error("Failed to mark player unsold:", error.response?.data || error.message);
    }
  }, [roomCode, initializeNewPlayer]);

  const bidPendingRef = useRef(false);

const handleTeamBid = (teamName) => {
  if (import.meta.env.DEV) {
    console.debug("[PERF][bid-click]", { roomId: roomCode, teamName, currentBid, timeLeft: timeLeftRef.current });
  }

  if (bidPendingRef.current) return;

  if (
    isPaused ||
    leadingTeam === teamName ||
    isCurrentPlayerSold ||
    rtmOpportunity ||
    !userTeamInfo ||
    exceedsPurse ||
    userSquadList.length >= FRANCHISE_SQUAD_LIMIT
  ) {
    if (import.meta.env.DEV) {
      console.debug("[PERF][bid-client-blocked]", { roomId: roomCode, teamName, isPaused, timeLeft: timeLeftRef.current, leadingTeam });
    }
    return;
  }

  bidPendingRef.current = true;

  const nextAmt = getNextBidAmount(currentBid, currentPlayer?.basePrice);
  const clientBidStartedAt = performance.now();
  const clientBidRequestedAtEpochMs = Date.now();

  socket.emit(
    "bidMade",
    { newBid: nextAmt, teamName, roomId: roomCode, playerId: currentPlayer?._id || currentPlayer?.id || null },
    (res) => {
      if (import.meta.env.DEV) {
        console.info("[PERF][bid-client-ack]", {
          roomId: roomCode,
          teamName,
          newBid: nextAmt,
          clientBidRequestedAtEpochMs,
          success: Boolean(res?.success),
          clientEmitToAckMs: Number((performance.now() - clientBidStartedAt).toFixed(2))
        });
      }

      bidPendingRef.current = false;

      if (!res?.success) {
        alert(res?.message || "Bid was rejected by the server.");
      }
    }
  );

  setTimeout(() => {
    bidPendingRef.current = false;
  }, 3000);
};

  const handleRTMInitialChoice = (decision) => {
    if (isSubmittingRTM || !rtmOpportunity) return;
    setIsSubmittingRTM(true);
    socket.emit("submitRTMDecision", {
      roomId: roomCode,
      decision,
      sessionId: rtmOpportunity.sessionId,
      teamName: userTeam,
      managerName: myManagerName
    }, (res) => {
      if (res && !res.success) {
        console.warn("RTM decision rejected:", res.message);
        alert(res.message || "Could not process RTM decision");
        setIsSubmittingRTM(false);
      }
    });
  };

  const handleRTMDecision = handleRTMInitialChoice;

  const handleTriggerRTM = () => {
    if (isSubmittingRTM) return;
    if (rtmOpportunity && rtmOpportunity.active) {
      if (rtmOpportunity.phase === "RTM_PENDING") {
        handleRTMInitialChoice("MATCH");
      } else if (rtmOpportunity.phase === "RTM_FINAL_DECISION_PENDING") {
        handleRTMFinalChoice("MATCH");
      }
      return;
    }

    if (!currentBid || currentBid <= 0) {
      alert("An opening bid must be placed before RTM can be exercised.");
      return;
    }

    const prevFranchise = resolvePreviousFranchise(currentPlayer) || resolvePreviousFranchise(enrichedCurrentPlayer);
    const cleanUserTeam = String(userTeam || "").trim().toUpperCase();
    const cleanPrev = String(prevFranchise || "").trim().toUpperCase();
    if (!cleanUserTeam || cleanUserTeam !== cleanPrev) return;

    setIsSubmittingRTM(true);
    socket.emit("triggerRTM", {
      roomId: roomCode,
      teamName: userTeam
    }, (res) => {
      setIsSubmittingRTM(false);
      if (res && !res.success) {
        console.warn("RTM trigger rejected:", res.message);
        alert(res.message || "Could not trigger RTM.");
      }
    });
  };

  const handleSubmitCounterBid = () => {
  if (
    isSubmittingRTM ||
    !rtmOpportunity ||
    rtmOpportunity.phase !== "RTM_COUNTER_BID_PENDING"
  ) return;

  const bidCr = parseFloat(counterBidInput);

  if (!Number.isFinite(bidCr) || bidCr <= 0) {
    alert("Please enter a valid counter-bid in Crores (e.g. 18.00)");
    return;
  }

  const bidRupees = Math.round(bidCr * 10000000);
  const currentBid = Number(rtmOpportunity.highestBid);

  if (!Number.isFinite(currentBid) || bidRupees <= currentBid) {
    alert(
      `Counter-bid must be higher than current bid of ₹${(currentBid / 10000000).toFixed(2)} Cr`
    );
    return;
  }

  if (
    String(userTeam || "").trim().toUpperCase() !==
    String(rtmOpportunity.highestBidder || "").trim().toUpperCase()
  ) return;

  setIsSubmittingRTM(true);

  socket.emit("submitRTMCounterBid", {
    roomId: roomCode,
    teamName: userTeam,
    counterBidAmount: bidRupees,
    noIncrease: false,
    sessionId: rtmOpportunity.sessionId,
    managerName: myManagerName
  }, (res) => {
    if (res && !res.success) {
      console.warn("Counter-bid rejected:", res.message);
      alert(res.message || "Counter-bid rejected");
      setIsSubmittingRTM(false);
    }
  });
};

  const handleNoIncrease = () => {
    if (isSubmittingRTM || !rtmOpportunity) return;
    if (String(userTeam || "").trim().toUpperCase() !== String(rtmOpportunity.highestBidder || "").trim().toUpperCase()) return;
    setIsSubmittingRTM(true);
    socket.emit("submitRTMCounterBid", {
      roomId: roomCode,
      teamName: userTeam,
      counterBidAmount: Number(rtmOpportunity.highestBid),
      noIncrease: true,
      sessionId: rtmOpportunity.sessionId,
      managerName: myManagerName
    }, (res) => {
      if (res && !res.success) {
        console.warn("Decline increase rejected:", res.message);
        setIsSubmittingRTM(false);
      }
    });
  };

  const handleRTMFinalChoice = (decision) => {
    if (isSubmittingRTM || !rtmOpportunity) return;
    if (String(userTeam || "").trim().toUpperCase() !== String(rtmOpportunity.rtmTeam || "").trim().toUpperCase()) return;
    setIsSubmittingRTM(true);
    socket.emit("submitRTMFinalDecision", {
      roomId: roomCode,
      decision,
      sessionId: rtmOpportunity.sessionId,
      teamName: userTeam,
      managerName: myManagerName
    }, (res) => {
      if (res && !res.success) {
        console.warn("Final RTM decision rejected:", res.message);
        alert(res.message || "Could not process final RTM decision");
        setIsSubmittingRTM(false);
      }
    });
  };

  useEffect(() => {
    auctionSnapshotRef.current = { roomId: roomCode, revision: -1 };
    let lastRefreshedResult = null;
    const snapshotActive = () => auctionSnapshotRef.current.roomId === roomCode && auctionSnapshotRef.current.revision >= 0;
    const applySnapshot = (data = {}) => {
      if (!shouldApplyAuctionSnapshot(auctionSnapshotRef.current, roomCode, data)) return;
      auctionSnapshotRef.current = { roomId: roomCode, revision: data.revision };
      if (data.player && String(stateRef.current.currentPlayer?._id || stateRef.current.currentPlayer?.id || "") !== String(data.activePlayerId)) {
        initializeNewPlayer(data.player);
      }
      setCurrentBid(data.currentBid);
      setLeadingTeam(data.leadingTeam);
      stateRef.current.currentBid = data.currentBid;
      stateRef.current.leadingTeam = data.leadingTeam;
      setIsPaused(data.isPaused);
      setSoldCount(data.soldCount);
      setUnsoldCount(data.unsoldCount);
      if (data.lastResult?.playerId) {
        const result = data.lastResult;
        if (lastRefreshedResult !== result.playerId) {
          lastRefreshedResult = result.playerId;
          Promise.all([fetchCurrentSet(), fetchAllTeams(), fetchRoomPlayersPool()]);
        }
        setCompletedLogs(prev => {
          if (prev.some(log => log.playerId === result.playerId)) return prev;
          const updated = [...prev, { ...result, set: result.set || "Uncategorized" }];
          try { localStorage.setItem(`completedLogs_${roomCode}`, JSON.stringify(updated)); } catch {}
          return updated;
        });
      }
      setRtmOpportunity(data.rtmState?.active ? data.rtmState : null);
      setThinkTimeUsedTeams(data.thinkTimeUses || []);
      const remaining = data.deadlineAt && !data.isPaused
        ? Math.max(0, Math.ceil((new Date(data.deadlineAt).getTime() - data.serverNow) / 1000)) : data.timeLeft;
      updateAuctionTimer({ timeLeft: remaining, timerLimit: data.timerLimit, isPaused: data.isPaused,
        deadlineAt: data.deadlineAt, serverNow: data.serverNow });
      if (!data.player && data.timerStatus === "RESOLVED") setAuctionComplete(true);
    };
    socket.on("auctionStateSnapshot", applySnapshot);
    const monitoredAuctionEvents = [
      "timerConfig", "auctionCounts", "timerTick", "pauseStateChanged", "activeManagersUpdate",
      "acceleratedModeActivated", "updateAuction", "rtmEligibilityCheckFailed", "rtmOpportunity", "rtmPhaseChange",
      "rtmTimerTick", "rtmDecisionResult", "thinkTimeExtended", "aiBotBidUpdate", "triggerBanner", "showBanner", "bannerTriggered", "auctionAdvanced",
      "auctionAdjudicationError"
    ];
    const listenerBaseline = new Map(monitoredAuctionEvents.map(eventName => [eventName, [...socket.listeners(eventName)]]));

    fetchCurrentPlayer();
    fetchCurrentSet();
    fetchAllTeams();
    fetchAuctionMode();
    api.get(`/counts/${roomCode}`).then(({ data }) => {
      setSoldCount(Number(data?.soldCount || 0));
      setUnsoldCount(Number(data?.unsoldCount || 0));
      if ([5, 6, 10].includes(Number(data?.timerLimit))) {
        setBidTimerLimit(Number(data.timerLimit));
      }
    }).catch((error) => console.warn("Could not hydrate auction counts:", error.message));

    socket.on('timerConfig', (d = {}) => {
      const limit = [5, 6, 10].includes(Number(d.timerLimit)) ? Number(d.timerLimit) : 6;
      setBidTimerLimit(limit);
      if (snapshotActive()) return;
      const activeLimit = [5, 6, 10].includes(Number(d.activeTimerLimit)) ? Number(d.activeTimerLimit) : limit;

      // timerConfig changes the configured duration. It must not restart the
      // live countdown unless the server explicitly includes a valid timeLeft.
      const configuredTimeLeft = Number(d.timeLeft);
      if (Number.isFinite(configuredTimeLeft)) setThinkTimeSeconds(Math.max(0, Math.floor(configuredTimeLeft)));
      updateAuctionTimer({
        ...(d.timeLeft !== undefined && d.timeLeft !== null && Number.isFinite(configuredTimeLeft)
          ? { timeLeft: configuredTimeLeft }
          : {}),
        ...(d.deadlineAt !== undefined ? { deadlineAt: d.deadlineAt } : {}),
        ...(d.serverNow !== undefined ? { serverNow: d.serverNow } : {}),
        timerLimit: activeLimit,
        ...(typeof d.isPaused === 'boolean' ? { isPaused: d.isPaused } : {})
      });
      if (typeof d.isPaused === 'boolean') {
        setIsPaused(previous => previous === d.isPaused ? previous : d.isPaused);
      }
      if (Array.isArray(d.thinkTimeUsedTeams)) setThinkTimeUsedTeams(d.thinkTimeUsedTeams.map(team => String(team).toUpperCase()));

      try { localStorage.setItem(`timerLimit_${roomCode}`, String(limit)); } catch {}
    });

    socket.on('auctionCounts', (d = {}) => {
      if (snapshotActive()) return;
      setSoldCount(Number(d.soldCount || 0));
      setUnsoldCount(Number(d.unsoldCount || 0));
    });

    socket.on('timerTick', (d) => {
      if (snapshotActive()) return;
      setAuctionComplete(false);
      const tickSeconds = Number(d?.timeLeft);
      if (import.meta.env.DEV && Number.isFinite(tickSeconds)) {
        pendingTimerRenderRef.current = {
          receivedAt: performance.now(),
          timeLeft: Math.max(0, Math.floor(tickSeconds)),
          renderCountAtReceive: renderPerfRef.current.totalRenderCount
        };
      }
      if (Number.isFinite(tickSeconds)) {
        setThinkTimeSeconds(Math.max(0, Math.floor(tickSeconds)));
        updateAuctionTimer({
          timeLeft: tickSeconds,
          ...(d?.deadlineAt !== undefined ? { deadlineAt: d.deadlineAt } : {}),
          ...(d?.serverNow !== undefined ? { serverNow: d.serverNow } : {}),
          timerLimit: d.timerLimit,
          isPaused: typeof d.isPaused === 'boolean' ? d.isPaused : undefined
        });
      }
      if (typeof d.isPaused === 'boolean') {
        setIsPaused(previous => previous === d.isPaused ? previous : d.isPaused);
      }
      if (d.currentBid !== undefined && Number(d.currentBid) !== Number(stateRef.current.currentBid)) {
        setCurrentBid(d.currentBid);
        stateRef.current.currentBid = d.currentBid;
      }
      if (d.leadingTeam !== undefined && d.leadingTeam !== stateRef.current.leadingTeam) {
        setLeadingTeam(d.leadingTeam);
        stateRef.current.leadingTeam = d.leadingTeam;
      }
      if (Array.isArray(d.thinkTimeUsedTeams)) setThinkTimeUsedTeams(d.thinkTimeUsedTeams.map(team => String(team).toUpperCase()));

      const remaining = Math.floor(tickSeconds);
      if (!d.isPaused && [3, 2, 1].includes(remaining)) {
        const current = stateRef.current.currentPlayer;
        const tickKey = `${current?._id || current?.name || "player"}:${d.deadlineAt || stateRef.current.currentBid}:${remaining}`;
        if (!playedCountdownChimesRef.current.has(tickKey)) {
          playedCountdownChimesRef.current.add(tickKey);
          if (playedCountdownChimesRef.current.size > 120) playedCountdownChimesRef.current.clear();
          const settings = soundSettingsRef.current;
          if (!settings.isMuted && settings.countdownSoundEnabled) playCountdownChime(settings.volume);
        }
      }
    });

    socket.on('thinkTimeExtended', (d = {}) => {
      if (String(d.playerId || '') !== String(stateRef.current.currentPlayer?._id || stateRef.current.currentPlayer?.id || '')) return;
      if (Array.isArray(d.thinkTimeUsedTeams)) setThinkTimeUsedTeams(d.thinkTimeUsedTeams.map(team => String(team).toUpperCase()));
      if (!snapshotActive() && d.deadlineAt) updateAuctionTimer({ deadlineAt: d.deadlineAt, timeLeft: d.timeLeft });
      setThinkTimeMessage(d.teamName === userTeam ? "+4 sec added" : `${d.teamName} added 4 sec`);
    });

    socket.on('aiBotBidUpdate', (d = {}) => {
      if (!d.teamName || !d.playerId) return;
      setLiveFeed(current => [...current, { id: `ai-bid-${d.playerId}-${d.teamName}-${d.newBid}`, type: 'system', text: `${d.teamName} AI manager bid ₹${(Number(d.newBid) / 10000000).toFixed(2)} Cr`, at: Date.now() }].slice(-80));
    });

    socket.on('pauseStateChanged', (d) => {
      if (snapshotActive()) return;
      setIsPaused(d.isPaused);
      updateAuctionTimer({
        isPaused: Boolean(d.isPaused),
        ...(d.timeLeft !== undefined ? { timeLeft: d.timeLeft } : {}),
        ...(d.deadlineAt !== undefined ? { deadlineAt: d.deadlineAt } : {}),
        ...(d.serverNow !== undefined ? { serverNow: d.serverNow } : {})
      });
    });

    socket.on('activeManagersUpdate', (d = {}) => {
      const rawList = Array.isArray(d.connectedList) ? d.connectedList : [];
      const connected = [];
      const discovered = {};
      rawList.forEach(item => {
        if (typeof item === "string") {
          connected.push(item);
        } else if (item?.teamName) {
          connected.push(item.teamName);
          if (item.managerName || item.userName || item.name) {
            discovered[item.teamName] = item.managerName || item.userName || item.name;
          }
        }
      });
      setActiveManagersCount(Number(d.count ?? connected.length));
      setConnectedManagersList(connected);
      setIsHostOnline(Boolean(d.hostOnline));
      if (Object.keys(discovered).length > 0) {
        updateTeamManagerMap(discovered);
      }
      setTimeout(broadcastMyIdentity, 180);
    });

    socket.on('acceleratedModeActivated', () => {
      setAcceleratedMode(true);
    });

    socket.on('updateAuction', (d = {}) => {
      if (snapshotActive()) return;
      const renderNeeded =
        Number(d.newBid) !== Number(stateRef.current.currentBid) ||
        d.teamName !== stateRef.current.leadingTeam;
      if (import.meta.env.DEV && renderNeeded) {
        pendingBidRenderRef.current.push({
          receivedAt: performance.now(),
          receivedAtEpochMs: Date.now(),
          newBid: Number(d.newBid),
          teamName: d.teamName
        });
        if (pendingBidRenderRef.current.length > 20) pendingBidRenderRef.current.shift();
      }
      setCurrentBid(d.newBid);
      setLeadingTeam(d.teamName);
      if (d.timeLeft !== undefined) {
        setThinkTimeSeconds(Math.max(0, Math.floor(Number(d.timeLeft))));
        updateAuctionTimer({ timeLeft: d.timeLeft, deadlineAt: d.deadlineAt, serverNow: d.serverNow, timerLimit: d.timerLimit });
      }
      stateRef.current.currentBid = d.newBid;
      stateRef.current.leadingTeam = d.teamName;
    });

    const handleBannerRelay = (payload = {}) => {
      const info = payload.soldInfo || payload.unsoldInfo || payload;
      if (info?.syncManager) {
        const { teamCode, managerName } = info.syncManager;
        if (teamCode && managerName) {
          updateTeamManagerMap({ [teamCode]: managerName });
        }
      }
      if (info?.syncTimerLimit) {
        const lim = [5, 6, 10].includes(Number(info.syncTimerLimit.limit)) ? Number(info.syncTimerLimit.limit) : 6;
        setBidTimerLimit(lim);
        try { localStorage.setItem(`timerLimit_${roomCode}`, String(lim)); } catch {}
      }
      if (info?.syncChat) {
        const msg = info.syncChat;
        setLiveFeed(prev => {
          if (prev.some(x => x.id === msg.id)) return prev;
          return [...prev.slice(-60), msg];
        });
      }
      const confirmedSaleInfo = getConfirmedSaleInfo(payload);
      if (confirmedSaleInfo) {
        const sInfo = confirmedSaleInfo;
        const pendingRtmResolution = rtmResolutionRef.current;
        const rtmDecision = pendingRtmResolution
          && normalizePlayerName(pendingRtmResolution.player?.name) === normalizePlayerName(sInfo.player)
          && String(pendingRtmResolution.winningTeam || "").toUpperCase() === String(sInfo.team || "").toUpperCase()
          && Number(pendingRtmResolution.amount) === Number(sInfo.amount)
          ? pendingRtmResolution.decision
          : null;
        if (rtmDecision) rtmResolutionRef.current = null;
        const celebrationKey = getSaleEventKey(roomCode, sInfo);
        if (!markSaleEventSeen(processedCelebrationsRef.current, celebrationKey)) return;
        const pTheme = teamThemes[sInfo.team] || teamThemes.None;
        const buyerMgr = sInfo.team === userTeam ? myManagerName : (managerNamesByTeam[sInfo.team] || pTheme.short || sInfo.team);
        
        setLiveFeed(prev => [
          ...prev.slice(-60),
          {
            id: `${Date.now()}-sold-${Math.random()}`,
            type: "sold",
            team: sInfo.team,
            teamShort: buyerMgr,
            color: pTheme.primary,
            amountCr: (Number(sInfo.amount) / 10000000).toFixed(2),
            player: sInfo.player
          }
        ]);

        setSoldBanner({
          anthemEventKey: celebrationKey,
          playerId: sInfo.playerId || '',
          teamId: sInfo.teamId || '',
          edition: sInfo.edition || edition || (auctionType === 'mini' ? '2026-mini' : '2025-mega'),
          player: sInfo.player,
          team: sInfo.team,
          amount: Number(sInfo.amount),
          role: sInfo.role,
          country: sInfo.country,
          isRtm: Boolean(sInfo.isRtm),
          rtmDecision,
          matchedFrom: sInfo.matchedFrom,
          photo: resolveArenaPlayerPhoto(
            normalizePlayerName(stateRef.current.currentPlayer?.name || stateRef.current.currentPlayer?.playerName) === normalizePlayerName(sInfo.player)
              ? stateRef.current.currentPlayer
              : { name: sInfo.player },
            playerRecordsRef.current
          )
        });
        playHammerSound();

        if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current);
        transitionTimeoutRef.current = setTimeout(() => {
          setSoldBanner(null);
        }, SOLD_CELEBRATION_MS);
      }
      if (payload.unsoldInfo) {
        const unsoldName = payload.unsoldInfo.player || stateRef.current.currentPlayer?.name;
        const activePlayer = stateRef.current.currentPlayer;
        if (!unsoldName || (activePlayer && normalizePlayerName(activePlayer.name || activePlayer.playerName) !== normalizePlayerName(unsoldName))) return;
        const record = playerRecordsRef.current[normalizePlayerName(unsoldName)];
        setUnsoldBanner({
          player: unsoldName,
          role: activePlayer?.role,
          country: activePlayer?.country,
          basePrice: activePlayer?.basePrice,
          photo: resolvePlayerPhoto(activePlayer || { name: unsoldName }, record)
        });
        if (unsoldTimeoutRef.current) clearTimeout(unsoldTimeoutRef.current);
        unsoldTimeoutRef.current = setTimeout(() => setUnsoldBanner(null), 3200);
      }
    };

    const handleRTMOpp = (d) => {
      const activeName = stateRef.current.currentPlayer?.name;
      // Discard if event belongs to a different player (e.g. stale Jos Buttler event while Rabada is active)
      if (d.player?.name && activeName && String(d.player.name).trim().toLowerCase() !== String(activeName).trim().toLowerCase()) {
        return;
      }
      setRtmOpportunity(d);
      setCounterBidInput("");
      const phase = d.phase || "RTM_PENDING";
      const dedupeKey = `${d.player?.name || activeName}_${phase}`;
      if (!loggedRtmPhasesRef.current.has(dedupeKey)) {
        loggedRtmPhasesRef.current.add(dedupeKey);
        let phaseText = `⚡ RIGHT TO MATCH: ${d.rtmTeam} has ${RTM_TIMER_SECONDS}s to exercise RTM for ${d.player?.name} at ₹${(d.highestBid / 10000000).toFixed(2)} Cr!`;
        if (phase === "RTM_COUNTER_BID_PENDING") {
          phaseText = `⚡ RTM COUNTER-BID: ${d.highestBidder} can now increase the bid above ₹${(d.highestBid / 10000000).toFixed(2)} Cr!`;
        } else if (phase === "RTM_FINAL_DECISION_PENDING") {
          phaseText = `⚡ RTM FINAL MATCH: ${d.rtmTeam} must decide to match the final bid of ₹${(d.counterBidAmount / 10000000).toFixed(2)} Cr!`;
        }
        setLiveFeed(prev => [
          ...prev.slice(-60),
          {
            id: `${Date.now()}-rtm-opp`,
            type: "system",
            text: phaseText
          }
        ]);
      }
    };

    const handleRTMPhaseChange = (d) => {
  const activeName = stateRef.current.currentPlayer?.name;

  if (
    d.player?.name &&
    activeName &&
    String(d.player.name).trim().toLowerCase() !==
      String(activeName).trim().toLowerCase()
  ) {
    return;
  }

  const finalBidAmount = Number(
    d.counterBidAmount ?? d.counterBid ?? d.highestBid
  );

  const updatedRTM = {
    ...d,
    active: true,
    counterBidAmount: finalBidAmount
  };

  setRtmOpportunity(updatedRTM);
  setIsSubmittingRTM(false);
  setCounterBidInput("");

  const phase = d.phase || "RTM_COUNTER_BID_PENDING";
  const dedupeKey = `${d.player?.name || activeName}_${phase}`;

  if (!loggedRtmPhasesRef.current.has(dedupeKey)) {
    loggedRtmPhasesRef.current.add(dedupeKey);

    setLiveFeed(prev => [
      ...prev.slice(-60),
      {
        id: `${Date.now()}-rtm-phase`,
        type: "system",
        text: phase === "RTM_COUNTER_BID_PENDING"
          ? `⚡ ${d.rtmTeam} exercised RTM! ${d.highestBidder} now has ${RTM_TIMER_SECONDS}s to raise the bid!`
          : `⚡ ${d.highestBidder} set final bid to ₹${(finalBidAmount / 10000000).toFixed(2)} Cr! ${d.rtmTeam} has ${RTM_TIMER_SECONDS}s to match or decline!`
      }
    ]);
  }
};

    const handleRTMTick = (d) => {
      setRtmOpportunity(prev => prev ? { ...prev, timeLeft: d.timeLeft } : null);
    };

    const handleRTMRes = (d) => {
      rtmResolutionRef.current = d;
      setRtmOpportunity(null);
      setIsSubmittingRTM(false);
      setCounterBidInput("");
      const isMatched = d.decision === "MATCHED";
      const amtCr = (d.amount / 10000000).toFixed(2);
      const dedupeKey = `${d.player?.name || "Player"}_RESOLVED`;
      if (!loggedRtmPhasesRef.current.has(dedupeKey)) {
        loggedRtmPhasesRef.current.add(dedupeKey);
        setLiveFeed(prev => [
          ...prev.slice(-60),
          {
            id: `${Date.now()}-rtm-res`,
            type: "system",
            text: isMatched
              ? `⚡ RTM WON! ${d.winningTeam} matched ₹${amtCr} Cr to claim ${d.player?.name}!`
              : `⚡ RTM DECLINED (${d.triggerReason || "Manual"}). ${d.player?.name} awarded to ${d.winningTeam} for ₹${amtCr} Cr.`
          }
        ]);
      }
    };

    const handleRtmEligibilityFailure = (data = {}) => {
      const activeId = String(stateRef.current.currentPlayer?._id || stateRef.current.currentPlayer?.id || "");
      if (data.playerId && activeId && String(data.playerId) !== activeId) return;
      setIsSubmittingRTM(false);
      setLiveFeed(prev => [...prev.slice(-60), {
        id: `${Date.now()}-rtm-check-warning`,
        type: "system",
        text: data.message || "RTM eligibility could not be verified. The player has not been sold; retry RTM."
      }]);
    };

    const handleAuctionAdjudicationError = (data = {}) => {
      const activeId = String(stateRef.current.currentPlayer?._id || stateRef.current.currentPlayer?.id || "");
      if (data.playerId && activeId && String(data.playerId) !== activeId) return;
      setLiveFeed(prev => [...prev.slice(-60), {
        id: `${Date.now()}-auction-adjudication-warning`,
        type: "system",
        text: data.message || "Auction action failed. Please reconnect and retry."
      }]);
    };

    socket.on("auctionAdjudicationError", handleAuctionAdjudicationError);
    socket.on("rtmEligibilityCheckFailed", handleRtmEligibilityFailure);
    socket.on("rtmOpportunity", handleRTMOpp);
    socket.on("rtmPhaseChange", handleRTMPhaseChange);
    socket.on("rtmTimerTick", handleRTMTick);
    socket.on("rtmDecisionResult", handleRTMRes);

    socket.on("triggerBanner", handleBannerRelay);
    socket.on("showBanner", handleBannerRelay);
    socket.on("bannerTriggered", handleBannerRelay);

    socket.on("auctionAdvanced", async (d = {}) => {
      if (!snapshotActive()) setRtmOpportunity(null);
      setIsSubmittingRTM(false);
      if (!snapshotActive() && d.soldCount !== undefined) setSoldCount(d.soldCount);
      if (!snapshotActive() && d.unsoldCount !== undefined) setUnsoldCount(d.unsoldCount);

      if (d.result) {
        const result = d.result;
        const previous = stateRef.current.currentPlayer;
        const entry = {
          playerId: result.playerId,
          set: previous?.setName || stateRef.current.currentSet || "Uncategorized",
          player: result.player, status: result.status, team: result.team,
          amount: Number(result.amount || 0)
        };
        setCompletedLogs(prev => {
          if (prev.some(log => result.playerId && log.playerId === result.playerId)) return prev;
          const updated = [...prev, entry];
          try { localStorage.setItem(`completedLogs_${roomCode}`, JSON.stringify(updated)); } catch {}
          return updated;
        });
        if (result.status === "UNSOLD") {
          setUnsoldBanner({
            player: result.player, role: previous?.role, country: previous?.country,
            basePrice: previous?.basePrice,
            photo: resolvePlayerPhoto(previous, playerRecordsRef.current[normalizePlayerName(result.player)])
          });
          if (unsoldTimeoutRef.current) clearTimeout(unsoldTimeoutRef.current);
          unsoldTimeoutRef.current = setTimeout(() => setUnsoldBanner(null), 3200);
        } else if (Number(result.amount) > highestBidRef.current) {
          highestBidRef.current = Number(result.amount);
          setHighestBid(Number(result.amount));
          setHighestPlayer(result.player);
        }
      }
      if (!d.isSold) setSoldBanner(null);

      if (snapshotActive()) return;

      if (d.nextPlayer) {
        const nextPlayerName = d.nextPlayer.name || d.nextPlayer.playerName || "Next player";
        setLiveFeed(prev => [...prev.slice(-60), {
          id: `${Date.now()}-next-player`,
          type: "system",
          text: `Player on the block: ${nextPlayerName}`
        }]);
        initializeNewPlayer(d.nextPlayer);
        Promise.all([fetchCurrentSet(), fetchAllTeams(), fetchRoomPlayersPool()]);
      } else {
        try {
          const res = await api.get(`/current/${roomCode}`);
          const nextPlayerName = res.data?.name || res.data?.playerName || "Next player";
          setLiveFeed(prev => [...prev.slice(-60), {
            id: `${Date.now()}-next-player`,
            type: "system",
            text: `Player on the block: ${nextPlayerName}`
          }]);
          initializeNewPlayer(res.data);
          Promise.all([fetchCurrentSet(), fetchAllTeams(), fetchRoomPlayersPool()]);
        } catch (error) {
          const message = error.response?.data?.message || "";
          if (error.response?.status === 404 && /auction completed/i.test(message)) {
            setAuctionComplete(true);
          }
        }
      }
    });

    const ownedListeners = monitoredAuctionEvents.flatMap(eventName =>
      socket.listeners(eventName).filter(listener => !listenerBaseline.get(eventName).includes(listener)).map(listener => [eventName, listener]));
    if (import.meta.env.DEV) {
      const listenerSnapshot = monitoredAuctionEvents.map(eventName => ({
        event: eventName,
        beforePageMount: listenerBaseline.get(eventName).length,
        afterPageMount: socket.listeners(eventName).length
      }));
      const duplicated = listenerSnapshot.filter(item => item.afterPageMount > 1);
      console.info("[PERF][auction-socket-listeners]", listenerSnapshot);
      if (duplicated.length) console.warn("[PERF][duplicate-socket-listeners]", duplicated);
    }

    return () => {
      socket.off("auctionStateSnapshot", applySnapshot);
      for (const [eventName, listener] of ownedListeners) socket.off(eventName, listener);
      if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current);
      if (unsoldTimeoutRef.current) clearTimeout(unsoldTimeoutRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode]);

  const handleShareWhatsApp = () => {
    const url = `${window.location.origin}/?room=${encodeURIComponent(roomCode || "")}`;
    const text = `🔥 Live IPL Auction in Room ${roomCode}! Join here: ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  const handleCopyLink = async () => {
    const url = `${window.location.origin}/?room=${encodeURIComponent(roomCode || "")}`;
    try {
      await navigator.clipboard.writeText(url);
      alert("Invite link copied to clipboard!");
    } catch {
      window.prompt("Copy room invite link:", url);
    }
  };

  const handleCopyRoomCode = async () => {
    const code = String(roomCode || "").trim();
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      window.prompt("Copy room code:", code);
    }
  };

  const handleSendChat = (e) => {
    e.preventDefault();
    if (!chatMessage.trim()) return;
    const myTheme = teamThemes[userTeam] || teamThemes.None;
    const msgObj = {
      id: `${Date.now()}-${userTeam}`,
      type: "chat",
      team: userTeam,
      teamShort: `${myManagerName} (${userTeam})`,
      color: myTheme.primary,
      text: chatMessage.trim()
    };
    setLiveFeed(prev => [...prev.slice(-60), msgObj]);
    socket.emit("triggerBanner", {
      roomId: roomCode,
      syncChat: msgObj
    });
    setChatMessage("");
  };

  const renderPlayingXIList = (squad) => {
    const safeSquad = (Array.isArray(squad) ? squad : []).map(p => ({
      ...p,
      playerName: p?.playerName || p?.name || p?.fullName || "Unknown player",
      role: p?.role || p?.playingRole || p?.category || "Player",
      country: p?.country || p?.nationality || "India"
    }));
    const safePlayingXI = (Array.isArray(playingXI) ? playingXI : []).map(p => ({
      ...p,
      playerName: p?.playerName || p?.name || p?.fullName || "Unknown player",
      role: p?.role || p?.playingRole || p?.category || "Player",
      country: p?.country || p?.nationality || "India"
    }));

    if (safeSquad.length === 0) {
      return (
        <div className="ax-xi-empty">
          No players bought yet. Win bids in the live auction to build your Playing XI!
        </div>
      );
    }

    const xiNames = new Set(safePlayingXI.map(p => p.playerName));
    const activeTeamTheme = teamThemes[userTeam] || teamThemes["None"];
    const overseasCount = safePlayingXI.filter(p => isOverseasCountry(p.country)).length;

    return (
      <div className="ax-xi-container">
        <div className="ax-xi-summary-bar">
          <div className="ax-xi-metric">
            <small>SELECTED</small>
            <strong style={{ color: safePlayingXI.length === 11 ? "#4ade80" : "#ffffff" }}>
              {safePlayingXI.length} / 11
            </strong>
          </div>
          <div className="ax-xi-metric">
            <small>OVERSEAS</small>
            <strong style={{ color: overseasCount >= 4 ? "#f87171" : "#38bdf8" }}>
              {overseasCount} / 4
            </strong>
          </div>
        </div>

        <div className="ax-xi-vertical-list">
          {safeSquad.map((player, idx) => {
            const isSelected = xiNames.has(player.playerName);
            const isOverseas = isOverseasCountry(player.country);
            const photoUrl = resolveArenaPlayerPhoto(player, playerRecordsByName);

            return (
              <div
                key={`${player.playerName}-${idx}`}
                className={`ax-xi-row ${isSelected ? "is-selected" : "is-benched"}`}
                style={{ "--team": activeTeamTheme.primary }}
              >
                <div className="ax-xi-row-left">
                  <span className="ax-xi-number">#{idx + 1}</span>
                  <div className="ax-xi-avatar">
                    <PlayerPhoto src={photoUrl} name={player.playerName} />
                  </div>
                  <div className="ax-xi-player-details">
                    <strong>{player.playerName}</strong>
                    <div className="ax-xi-player-tags">
                      <span className="ax-xi-role-tag">{player.role || "Player"}</span>
                      <span className={`ax-xi-country-tag ${isOverseas ? "is-overseas" : "is-indian"}`}>
                        {getFlagEmoji(player.country)} {player.country} {isOverseas ? "(✈️)" : ""}
                      </span>
                      {player.price ? (
                        <span className="ax-xi-price-tag">₹{((Number(player.price) || 0) / 10000000).toFixed(2)} Cr</span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  className={`ax-xi-toggle-btn ${isSelected ? "is-in-xi" : "is-bench"}`}
                  onClick={() => togglePlayingXI(player)}
                >
                  {isSelected ? "✓ In XI" : "+ Bench"}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  if (auctionComplete) return <AuctionCompletionDashboard roomCode={roomCode} isHost={isHost} onRoundOpened={() => setAuctionComplete(false)} />;

  if (arenaError) {
    return (
      <div className="ax-screen" style={{ justifyContent: 'center', alignItems: 'center', padding: 24 }}>
        <div className="ca-card" style={{ maxWidth: 520, textAlign: 'center', display: 'grid', gap: 14 }}>
          <h1 className="ca-pixel-title" style={{ margin: 0, color: 'var(--ca-status-danger)' }}>RETENTION FINALIZATION REQUIRED</h1>
          <p style={{ color: 'var(--ca-text-secondary)', margin: 0, fontSize: 15, lineHeight: 1.6 }}>{arenaError}</p>
          <button
            type="button"
            className="ca-btn ca-btn--primary"
            onClick={() => {
              sessionStorage.setItem("ipl_screen", "retention");
              window.location.reload();
            }}
          >
            Open Retention Centre →
          </button>
        </div>
      </div>
    );
  }

  if (!currentPlayer) return <div className="v2-loading" role="status">PREPARING ARENA...</div>;

  const userTeamInfo = allTeamsData.find(t => t.teamName === userTeam);
  const fallbackStartingPurse = edition === "2026-mini" ? 1250000000 : 1200000000;
  const userPurseCr = ((userTeamInfo?.purse ?? fallbackStartingPurse) / 10000000).toFixed(2);
  const userSquadList = userTeamInfo?.squad || [];
  const selectedRetentionRecords = Array.isArray(userTeamInfo?.retentionSelection) && userTeamInfo.retentionSelection.length
    ? userTeamInfo.retentionSelection
    : (Array.isArray(userTeamInfo?.retainedPlayers) ? userTeamInfo.retainedPlayers : []);
  const selectedRetainedNames = selectedRetentionRecords
    .map(player => String(player?.playerName || player?.name || player || "").trim())
    .filter(Boolean);
  const retentionBasedRtmAllocation = edition === "2026-mini"
    ? 0
    : selectedRetainedNames.length <= 4 ? 2 : selectedRetainedNames.length === 5 ? 1 : 0;
  const liveRtmRemaining = rtmOpportunity?.active && String(rtmOpportunity.rtmTeam || "").toUpperCase() === String(userTeam || "").toUpperCase()
    ? Number(rtmOpportunity.rtmCardsRemaining)
    : Number(userTeamInfo?.rtmCardsRemaining);
  const rtmCardsRemaining = Number.isFinite(liveRtmRemaining) ? Math.max(0, liveRtmRemaining) : retentionBasedRtmAllocation;
  const rtmCardsAllocated = Math.max(retentionBasedRtmAllocation, rtmCardsRemaining);
  const rtmCardSlots = Array.from({ length: 4 }, (_, index) => ({
    number: index + 1,
    status: index < rtmCardsRemaining ? "available" : index < rtmCardsAllocated ? "used" : "unallocated"
  }));
  const isOverseasPlayer = currentPlayer.country && currentPlayer.country.toLowerCase() !== "india";
  const displayBidCr = currentBid === 0
    ? basePriceLakhsToCrores(currentPlayer.basePrice).toFixed(2)
    : (currentBid / 10000000).toFixed(2);

  const currentPlayerNameKey = normalizePlayerName(currentPlayer.name || currentPlayer.playerName);
  const careerRecord = currentPlayer.serialNumber != null || edition === "2026-mini"
    ? {}
    : (playerRecordsByName[currentPlayerNameKey] || {});
  const enrichedCurrentPlayer = {
    ...careerRecord,
    ...currentPlayer,
    stats: { ...(careerRecord.stats || {}), ...(currentPlayer.stats || {}) },
    careerStats: currentPlayer.careerStats || careerRecord.careerStats || null
  };

  const richStats = getPlayerRichStats(enrichedCurrentPlayer);
  const currentRoleBucket = roleBucket(currentPlayer);
  const statProfile = currentRoleBucket === "Bowlers"
    ? ["matches", "wickets", "economy", "average"]
    : currentRoleBucket === "All-rounders"
      ? ["matches", "runs", "wickets", "economy"]
      : ["matches", "runs", "average", "strike rate", "50s"];
  const compactStatEntries = [];
  const seenStatLabels = new Set();
  richStats.forEach(section => {
    (section.stats || []).forEach(([label, value]) => {
      const normalized = String(label || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const key = statProfile.find(item => normalized === item || normalized.includes(item));
      if (key && !seenStatLabels.has(key) && value !== undefined && value !== null && value !== "") {
        seenStatLabels.add(key);
        compactStatEntries.push([label, value]);
      }
    });
  });
  const pFullName = currentPlayer.name || currentPlayer.playerName || "Player";
  const playerPhotoUrl = resolveArenaPlayerPhoto(currentPlayer, playerRecordsByName);

  // ---- derived presentation values (no new business logic) ----
  const myTheme = teamThemes[userTeam] || teamThemes.None;
  const leadTheme = teamThemes[leadingTeam] || teamThemes.None;
  const leadManager = leadingTeam === "None"
    ? ""
    : (leadingTeam === userTeam ? myManagerName : (managerNamesByTeam[leadingTeam] || ""));
  const nextBidAmount = getNextBidAmount(currentBid, currentPlayer.basePrice);
  const exceedsPurse = userTeamInfo?.purse !== undefined && nextBidAmount > Number(userTeamInfo.purse);
  const isCurrentPlayerSold = Boolean(
    soldBanner && normalizePlayerName(soldBanner.player) === normalizePlayerName(currentPlayer?.name || currentPlayer?.playerName)
  );
  const bidDisabled =
    isPaused ||
    isCurrentPlayerSold ||
    Boolean(rtmOpportunity) ||
    leadingTeam === userTeam ||
    !userTeamInfo ||
    exceedsPurse ||
    Boolean(userTeamInfo && userSquadList.length >= FRANCHISE_SQUAD_LIMIT);
  const setRaw = String(currentPlayer?.setName || currentSet || "").trim();
  const setCode = setRaw ? setRaw.split(":")[0].trim() : "";
  const setLabelText = setRaw.includes(":") ? setRaw.split(":").slice(1).join(":").trim() : "";
  // Only shown when the player record actually carries a boolean flag.
  const cappedFlag = [enrichedCurrentPlayer.isCapped, enrichedCurrentPlayer.capped].find(v => typeof v === "boolean");

  const teamsBoard = Object.keys(teamThemes).filter(code => code !== "None").map(code => {
    const record = allTeamsData.find(t => t.teamName === code);
    const squad = Array.isArray(record?.squad) ? record.squad : [];
    return { code, theme: teamThemes[code], record, squad, overseas: squad.filter(p => isOverseasCountry(p?.country || p?.nationality)).length };
  });

  const userRoleCounts = roleCounts(userSquadList);
  const userOverseas = userSquadList.filter(p => isOverseasCountry(p?.country || p?.nationality)).length;

  const viewTeamCode = selectedSquadTeam || userTeam;
  const viewTeamRecord = allTeamsData.find(t => t.teamName === viewTeamCode);
  const viewTeamSquad = Array.isArray(viewTeamRecord?.squad) ? viewTeamRecord.squad : [];
  const viewTeamTheme = teamThemes[viewTeamCode] || teamThemes.None;

  const safeXI = (Array.isArray(playingXI) ? playingXI : []);
  const xiNames = new Set(safeXI.map(p => p?.playerName || p?.name));
  const benchList = userSquadList.filter(p => !xiNames.has(p?.playerName || p?.name));
  const xiCounts = roleCounts(safeXI);
  const xiOverseas = safeXI.filter(p => isOverseasCountry(p?.country || p?.nationality)).length;
  const xiBowlingOptions = (xiCounts.Bowlers || 0) + (xiCounts["All-rounders"] || 0);
  const xiNeeds = [];
  if (safeXI.length > 0 && !(xiCounts.Wicketkeepers > 0)) xiNeeds.push("Add a wicketkeeper");
  if (safeXI.length >= 6 && xiBowlingOptions < 5) xiNeeds.push(`Add ${5 - xiBowlingOptions} more bowling option${5 - xiBowlingOptions === 1 ? "" : "s"}`);
  if (safeXI.length > 0 && safeXI.length < 11) xiNeeds.push(`${11 - safeXI.length} more slot${11 - safeXI.length === 1 ? "" : "s"} to fill`);

  const squadTargets = { Wicketkeepers: 2, Batters: 6, "All-rounders": 4, Bowlers: 7 };
  const squadGaps = Object.entries(squadTargets)
    .map(([role, target]) => [role, target - (userRoleCounts[role] || 0)])
    .filter(([, missing]) => missing > 0);
  const battingDepth = (userRoleCounts.Batters || 0) + (userRoleCounts.Wicketkeepers || 0) + (userRoleCounts["All-rounders"] || 0);
  const bowlingDepth = (userRoleCounts.Bowlers || 0) + (userRoleCounts["All-rounders"] || 0);

  const navItems = [
    { key: "live", label: "Arena", icon: "◆" },
    { key: "mysquad", label: "Squads", icon: "♙" },
    { key: "rankings", label: "Ranking", icon: "≡" },
    { key: "allsquads", label: "Franchises" },
    { key: "xi", label: "Playing XI", icon: "Ⅺ" },
    { key: "hq", label: "Team HQ", icon: "⌂" },
    { key: "trades", label: "Trades", icon: "⇄" },
    { key: "logs", label: "Logs", icon: "◷" }
  ];
  const handleNav = (key) => {
    if (key === "history") return setIsCompletedSetsOpen(true);
    const roomPath = encodeURIComponent(roomCode || "");
    const destinations = {
      hq: `/team/${roomPath}`,
      xi: `/playing-xi/${roomPath}`,
      trades: `/trades/${roomPath}`
    };
    if (destinations[key]) {
      navigate(destinations[key]);
      return;
    }
    setActiveView(key);
  };

  const activityItems = liveFeed.filter(item => item.type !== "chat");
  const bidItems = liveFeed.filter(item => item.type === "bid");
  const roomEventItems = liveFeed.filter(item => item.type !== "chat" && item.type !== "bid");
  const chatItems = liveFeed.filter(item => item.type === "chat");

  const renderFeedItem = (item) => (
    <li key={item.id} className={`ax-feed-item is-${item.type}`}>
      {item.type === "system"
        ? <span className="ax-chip-team is-system">i</span>
        : <span className="ax-chip-team" style={{ background: item.color || "#334155" }}>{item.team && item.team !== "None" ? item.team : "—"}</span>}
      <div className="ax-feed-text">
        {item.type === "bid" && (<><strong style={{ color: item.color }}>{item.teamShort}</strong> bid <b className="ax-gold">₹{item.amountCr} Cr</b> for {item.player}</>)}
        {item.type === "sold" && (<>{item.player} <b className="ax-sold-word">sold</b> to {item.teamShort} for <b className="ax-gold">₹{item.amountCr} Cr</b></>)}
        {item.type === "unsold" && (<>{item.player} went <b className="ax-unsold-word">unsold</b></>)}
        {item.type === "system" && item.text}
        {item.type === "chat" && (<><strong style={{ color: item.color }}>{item.teamShort}</strong><span className="ax-chat-text">{item.text}</span></>)}
      </div>
      <time>{fmtClock(item.id)}</time>
    </li>
  );

  const renderSquadRows = (squad, accent) => (
    squad.length === 0 ? (
      <p className="ax-empty">No players signed yet.</p>
    ) : (
      <ul className="ax-squad-list">
        {squad.map((p, i) => {
          const name = p?.playerName || p?.name || "Unknown player";
          const country = p?.country || p?.nationality || "India";
          const overallRating = ratingForSquad(p)?.ratings?.overall;
          return (
            <li key={`${name}-${i}`} className="ax-squad-row" style={{ "--team": accent }}>
              <PlayerPhoto src={resolveArenaPlayerPhoto(p, playerRecordsByName)} name={name} />
              <div className="ax-squad-main">
                <strong>{name}</strong>
                <span>{p?.role || "Player"} · {getFlagEmoji(country)} {country}{isOverseasCountry(country) ? " · Overseas" : ""}</span>
              </div>
              <b className="ax-squad-price">{toCr(p?.price)}</b>
              {overallRating != null && (
                <span className="ax-squad-rating" aria-label={`Player rating ${Math.round(overallRating)} out of 100`}>
                  {Math.round(overallRating)}<small>OVR</small>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    )
  );

  const renderRoleChips = (counts) => (
    <div className="ax-role-chips">
      {["Batters", "Wicketkeepers", "All-rounders", "Bowlers", "Other"].filter(r => counts[r]).map(r => (
        <span key={r}>{r} <b>{counts[r]}</b></span>
      ))}
      {Object.keys(counts).length === 0 && <span>No players yet</span>}
    </div>
  );

  const renderRaiseButton = (small = false) => (
    <button
      type="button"
      className={`ax-raise ${small ? "is-small" : ""} ${leadingTeam === userTeam ? "is-leading" : ""}`}
      onClick={() => handleTeamBid(userTeam)}
      disabled={bidDisabled}
    >
      <span className="ax-raise-main">{leadingTeam === userTeam ? "You hold the bid" : "Place bid"}</span>
      {!small && (
        <span className="ax-raise-sub">
          {leadingTeam === userTeam ? `${toCr(currentBid)} · waiting for a counter` : `Bid ${toCr(nextBidAmount)}`}
        </span>
      )}
    </button>
  );

  const renderPassButton = () => (
    <button
      type="button"
      className="ax-pass"
      onClick={() => handleUnsold()}
      disabled={!isHost || isPaused || isCurrentPlayerSold || currentBid > 0 || leadingTeam !== "None" || Boolean(rtmOpportunity) || !currentPlayer}
      title={!isHost
        ? "Only the host can pass a player"
        : (currentBid > 0 || leadingTeam !== "None"
          ? "A bid has already been placed; the player must be sold or resolved through RTM"
          : "Pass this player immediately when no bid has been placed") }
    >
      <span aria-hidden="true">×</span> Pass
    </button>
  );

  // Single compact contextual RTM button beside "Raise paddle".
  // Displays the current player's 2024 franchise, remaining RTM cards, and contextual status.
  const renderRTMButton = (small = false) => {
    if (!currentPlayer) return null;
    const prevFranchise = resolvePreviousFranchise(currentPlayer) || resolvePreviousFranchise(enrichedCurrentPlayer);
    const cleanPrev = String(prevFranchise || "").trim().toUpperCase();
    const cleanUserTeam = String(userTeam || "").trim().toUpperCase();
    const cleanLeader = String(leadingTeam || "").trim().toUpperCase();
    const isRtmActive = Boolean(
  rtmOpportunity &&
  rtmOpportunity.active === true &&
  rtmOpportunity.rtmTeam &&
  String(rtmOpportunity.rtmTeam).trim().toUpperCase() === cleanUserTeam
);
    const hasOpeningBid = currentBid > 0 && leadingTeam && leadingTeam !== "None";

    // Fallback card lookup
    const record = allTeamsData.find(t => String(t.teamName).trim().toUpperCase() === cleanPrev)
      || (cleanUserTeam === cleanPrev ? userTeamInfo : null);
    const rawCards = record?.rtmCardsRemaining;
    const cardsKnown = rawCards !== undefined && rawCards !== null && Number.isFinite(Number(rawCards));
    const rtmCardsLeft = cardsKnown ? Number(rawCards) : 0;

    const isPrevFranchiseManager = Boolean(cleanUserTeam) && cleanUserTeam === cleanPrev;
    const canExercise = isPrevFranchiseManager;
    const canRetryAtExpiry = Boolean(
      Number(timerBoundary) === 0 &&
      isPrevFranchiseManager &&
      hasOpeningBid &&
      cleanLeader !== cleanPrev &&
      !isPaused &&
      !isCurrentPlayerSold
    );
    const prevPurse = record?.purse !== undefined ? Number(record.purse) : (isPrevFranchiseManager ? Number(userTeamInfo?.purse ?? fallbackStartingPurse) : fallbackStartingPurse);
    const hasPurse = prevPurse >= currentBid;

    let buttonState = "ready"; // "ready" | "in_progress" | "disabled"
    let title = `Exercise Right To Match for ${cleanPrev} (${rtmCardsLeft} cards remaining)`;
    let disabled = false;

    if (!cleanPrev) {
      buttonState = "disabled";
      title = "No 2024 franchise found for this player";
      disabled = true;
    } else if (isRtmActive) {
      buttonState = "in_progress";
      title = `RTM opportunity in progress (${rtmOpportunity.timeLeft}s left)`;
      disabled = false;
    } else if (rtmCardsLeft <= 0 && !canRetryAtExpiry) {
      buttonState = "disabled";
      title = cardsKnown ? `${cleanPrev} has no RTM cards remaining` : `Checking RTM cards for ${cleanPrev}`;
      disabled = true;
    } else if (!hasOpeningBid) {
      buttonState = "disabled";
      title = `Waiting for an opening bid before ${cleanPrev} can exercise RTM`;
      disabled = true;
    } else if (cleanLeader === cleanPrev) {
      buttonState = "disabled";
      title = `${cleanPrev} already holds the highest bid`;
      disabled = true;
    } else if (!hasPurse && !canRetryAtExpiry) {
      buttonState = "disabled";
      title = `${cleanPrev} does not have sufficient purse balance to match ₹${toCr(currentBid)}`;
      disabled = true;
    } else if (!canExercise) {
      buttonState = "disabled";
      title = `Only the ${cleanPrev} manager can exercise RTM`;
      disabled = true;
    } else if (isPaused || timerBoundary > 0 || isCurrentPlayerSold) {
      buttonState = "disabled";
      title = isPaused
        ? "Auction is paused"
        : (timerBoundary > 0 ? "RTM unlocks when the server countdown reaches zero" : "Sale in progress");
      disabled = true;
    } else if (Number(timerBoundary) === 0) {
      // The server normally opens RTM automatically at expiry. Keep this
      // action available as a safe retry if the automatic eligibility check
      // or RTM broadcast was delayed.
      title = `RTM is ready for ${cleanPrev}; click to retry if no opportunity appeared`;
    }

    if (isSubmittingRTM) {
      disabled = true;
    }

    reportRtmGate({
      gate: disabled ? `DISABLED: (${title})` : `READY: RTM (${cleanPrev}, ${rtmCardsLeft} cards)`,
      player: currentPlayer.name || currentPlayer.playerName,
      previousFranchise: cleanPrev || null,
      rtmCardsLeft,
      userTeam,
      isHost,
      currentBid,
      leadingTeam,
      isPaused,
      timeLeft: timeLeftRef.current,
      soldBanner: Boolean(soldBanner)
    });

    return (
      <button
        type="button"
        className={`ax-rtm-btn ${small ? "is-small" : ""} ${buttonState === "ready" ? "is-ready" : ""} ${buttonState === "in_progress" ? "is-in-progress" : ""} ${disabled ? "is-disabled" : ""}`}
        onClick={handleTriggerRTM}
        disabled={disabled}
        title={title}
        aria-label={`RTM: ${title}`}
      >
        <span className="ax-rtm-btn-main">
          {isSubmittingRTM ? <span className="ax-rtm-spinner" /> : "RTM"}
        </span>
      </button>
    );
  };

  const handleThinkTime = () => {
    if (isRequestingThinkTime || !roomCode || !userTeam) return;
    setIsRequestingThinkTime(true);
    setThinkTimeMessage("");
    socket.emit("requestThinkTime", {
      roomId: roomCode,
      teamName: userTeam,
      playerId: currentPlayer?._id || currentPlayer?.id || null
    }, response => {
      setIsRequestingThinkTime(false);
      if (!response?.success) {
        setThinkTimeMessage(response?.message || "Think Time could not be added.");
        return;
      }
      setThinkTimeUsedTeams(current => current.includes(userTeam) ? current : [...current, userTeam]);
      setThinkTimeMessage("+4 sec added");
    });
  };

  const renderThinkTimeButton = () => {
    if (!currentPlayer || !userTeam) return null;
    const used = thinkTimeUsedTeams.includes(userTeam);
    const finalSeconds = thinkTimeSeconds > 0 && thinkTimeSeconds <= 3;
    const disabled = used || isRequestingThinkTime || !finalSeconds || isPaused || Boolean(rtmOpportunity?.active) || isCurrentPlayerSold || auctionComplete;
    return (
      <span className="ax-think-wrap">
        <button type="button" className="ax-think-btn" onClick={handleThinkTime} disabled={disabled} title={used ? "Your franchise used its extension for this player" : "Add one 4 second extension during the final seconds"}>
          {isRequestingThinkTime ? "…" : used ? "✓ Used" : "+4 sec"}
        </button>
        {thinkTimeMessage && <small className={`ax-think-message ${thinkTimeMessage.toLowerCase().includes("added") ? "is-success" : "is-error"}`} role="status">{thinkTimeMessage}</small>}
      </span>
    );
  };

  const canForceUnsold = Boolean(isHost && currentPlayer && !isPaused && !rtmOpportunity?.active && !isCurrentPlayerSold && currentBid === 0 && leadingTeam === "None" && thinkTimeSeconds <= 0);
  const handleForceUnsold = async () => {
    if (!canForceUnsold || isForcingUnsold) return;
    if (!window.confirm(`Mark ${pFullName} UNSOLD and advance the auction? Use this only if the expired player is stuck.`)) return;
    setIsForcingUnsold(true);
    try {
      const { data } = await api.post('/force-unsold', { roomId: roomCode, playerId: currentPlayer?._id || currentPlayer?.id });
      if (!data?.success) setThinkTimeMessage(data?.message || 'The player could not be recovered.');
    } catch (error) {
      setThinkTimeMessage(error.response?.data?.message || 'The player could not be recovered.');
    } finally { setIsForcingUnsold(false); }
  };

  return (
    <div className={`ax-screen ${activeView === "live" ? "is-live-auction" : ""}`} ref={containerRef}>
      <AmbientBackdrop />
      {connectionStatus !== "connected" && <div className="ax-conn-banner" role="status">
        {connectionStatus === "connecting" ? "Reconnecting to auction…" : "Connection lost. Reconnecting…"}
      </div>}
      <TopThreePressConference roomCode={roomCode} userTeam={userTeam} />

      {/* RIGHT TO MATCH (RTM) OVERLAY */}
      {rtmOpportunity && rtmOpportunity.active && (() => {
        const cleanUserTeam = String(userTeam || "").trim().toUpperCase();
        const cleanRtmTeam = String(rtmOpportunity.rtmTeam || "").trim().toUpperCase();
        const cleanHighestBidder = String(rtmOpportunity.highestBidder || "").trim().toUpperCase();
        const canActInitial = Boolean(cleanUserTeam && cleanUserTeam === cleanRtmTeam);
        const canActCounter = Boolean(cleanUserTeam && cleanUserTeam === cleanHighestBidder);
        const canActFinal = Boolean(cleanUserTeam && cleanUserTeam === cleanRtmTeam);
        const rtmPhase = rtmOpportunity.phase || "RTM_PENDING";
        const rtmStageLabel = rtmPhase === "RTM_COUNTER_BID_PENDING"
          ? "Stage 2 · Winning franchise counter-bid"
          : rtmPhase === "RTM_FINAL_DECISION_PENDING"
            ? "Stage 3 · Original franchise final decision"
            : "Stage 1 · Original franchise decision";

        return (
          <div className="ax-rtm-overlay" role="dialog" aria-modal="true" aria-label="Right To Match Opportunity">
            <div
              className="ax-rtm-card"
              style={{ "--team": teamThemes[rtmOpportunity.rtmTeam]?.primary || "#d9ac53" }}
            >
              <div className="ax-rtm-header">
                <div className="ax-rtm-badge">
                  <i /> RIGHT TO MATCH · {rtmStageLabel}
                </div>
                <div className={`ax-rtm-timer ${rtmOpportunity.timeLeft <= 2 ? "danger" : ""}`}>
                  <span>{rtmOpportunity.timeLeft}</span>
                  <small>sec</small>
                </div>
              </div>

              <div className="ax-rtm-body">
                <PlayerPhoto
                  src={resolveArenaPlayerPhoto(rtmOpportunity.player, playerRecordsByName)}
                  name={rtmOpportunity.player?.name}
                  className="is-rtm"
                />

                <div className="ax-rtm-info">
                  <h2>{rtmOpportunity.player?.name}</h2>
                  <div className="ax-rtm-role">
                    {rtmOpportunity.player?.role} • {rtmOpportunity.player?.country || "India"} • {rtmOpportunity.player?.category || "Player"}
                  </div>

                  <div className="ax-rtm-matchup">
                    <div className="ax-rtm-team-box">
                      <TeamLogo
                        code={rtmOpportunity.highestBidder}
                        logo={teamThemes[rtmOpportunity.highestBidder]?.logo}
                        color={teamThemes[rtmOpportunity.highestBidder]?.primary}
                        size={36}
                      />
                      <div className="ax-rtm-team-meta">
                        <small>Winning Bidder</small>
                        <strong>{teamThemes[rtmOpportunity.highestBidder]?.short || rtmOpportunity.highestBidder}</strong>
                      </div>
                    </div>

                    <span className="ax-rtm-vs">VS</span>

                    <div className="ax-rtm-team-box is-right">
                      <div className="ax-rtm-team-meta">
                        <small>Original Franchise</small>
                        <strong>{teamThemes[rtmOpportunity.rtmTeam]?.short || rtmOpportunity.rtmTeam}</strong>
                      </div>
                      <TeamLogo
                        code={rtmOpportunity.rtmTeam}
                        logo={teamThemes[rtmOpportunity.rtmTeam]?.logo}
                        color={teamThemes[rtmOpportunity.rtmTeam]?.primary}
                        size={36}
                      />
                    </div>
                  </div>

                  <div className="ax-rtm-price-banner">
                    <div>
                      <small>Highest Bid to Match</small>
                      <strong>₹{(Number(rtmOpportunity.highestBid) / 10000000).toFixed(2)} Cr</strong>
                    </div>
                    <div className="ax-rtm-cards-pill">
                      {rtmOpportunity.rtmCardsRemaining} RTM {rtmOpportunity.rtmCardsRemaining === 1 ? "Card" : "Cards"} Left
                    </div>
                  </div>
                </div>
              </div>

              {/* Decision Controls: Phase 1 (Initial RTM), Phase 2 (Counter-Bid), Phase 3 (Final Decision) */}
              {(!rtmOpportunity.phase || rtmOpportunity.phase === "RTM_PENDING") && (
                canActInitial ? (
                  <div className="ax-rtm-actions">
                    <button
                      type="button"
                      className="ax-rtm-btn ax-rtm-btn-match"
                      onClick={() => handleRTMInitialChoice("MATCH")}
                      disabled={isSubmittingRTM}
                    >
                      {isSubmittingRTM ? (
                        <span className="ax-rtm-spinner" />
                      ) : (
                        <>✓ ACCEPT RTM · REQUEST COUNTER-BID</>
                      )}
                    </button>
                    <button
                      type="button"
                      className="ax-rtm-btn ax-rtm-btn-decline"
                      onClick={() => handleRTMInitialChoice("DECLINE")}
                      disabled={isSubmittingRTM}
                    >
                      ✕ REJECT RTM · SELL TO {rtmOpportunity.highestBidder}
                    </button>
                  </div>
                ) : (
                  <div className="ax-rtm-spectator-msg">
                    <div className="ax-rtm-spinner" />
                    <span>
                      <strong>{teamThemes[rtmOpportunity.rtmTeam]?.name || rtmOpportunity.rtmTeam}</strong> is deciding whether to exercise Right To Match (RTM)... Decision in <strong>{rtmOpportunity.timeLeft}s</strong>.
                    </span>
                  </div>
                )
              )}

              {rtmOpportunity.phase === "RTM_COUNTER_BID_PENDING" && (
                canActCounter ? (
                  <div className="ax-rtm-counter-section">
                    <div className="ax-rtm-price-banner">
  <div>
    <small>
      {teamThemes[rtmOpportunity.rtmTeam]?.short || rtmOpportunity.rtmTeam} EXERCISED RTM
    </small>
    <strong>
      ₹{(Number(rtmOpportunity.highestBid) / 10000000).toFixed(2)} Cr
    </strong>
  </div>

  <div className="ax-rtm-cards-pill">
    COUNTER-BID REQUIRED
  </div>
</div>
                    <div className="ax-rtm-input-row">
                      <div className="ax-rtm-input-label">
                        <span>ENTER COUNTER-BID AMOUNT</span>
                        <small>Must be &gt; ₹{(Number(rtmOpportunity.highestBid) / 10000000).toFixed(2)} Cr</small>
                      </div>
                      <div className="ax-rtm-input-wrapper">
                        <span className="ax-rtm-currency">₹</span>
                        <input
                          type="number"
                          step="0.25"
                          className="ax-rtm-input"
                          placeholder={((Number(rtmOpportunity.highestBid) + 10000000) / 10000000).toFixed(2)}
                          value={counterBidInput}
                          onChange={(e) => setCounterBidInput(e.target.value)}
                          disabled={isSubmittingRTM}
                          autoFocus
                        />
                        <span className="ax-rtm-suffix">Cr</span>
                      </div>
                      <div className="ax-rtm-chips">
                        {[1, 2, 3, 4, 5].map(inc => {
                          const chipCr = ((Number(rtmOpportunity.highestBid) + inc * 10000000) / 10000000).toFixed(2);
                          return (
                            <button
                              key={inc}
                              type="button"
                              className="ax-rtm-chip-btn"
                              onClick={() => setCounterBidInput(chipCr)}
                            >
                              +₹{inc} Cr ({chipCr} Cr)
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="ax-rtm-actions">
                      <button
                        type="button"
                        className="ax-rtm-btn ax-rtm-btn-match"
                        onClick={handleSubmitCounterBid}
                        disabled={isSubmittingRTM}
                      >
                        {isSubmittingRTM ? <span className="ax-rtm-spinner" /> : <>▲ SUBMIT COUNTER-BID</>}
                      </button>
                      <button
                        type="button"
                        className="ax-rtm-btn ax-rtm-btn-decline"
                        onClick={handleNoIncrease}
                        disabled={isSubmittingRTM}
                      >
                        ✕ NO INCREASE / KEEP ₹{(Number(rtmOpportunity.highestBid) / 10000000).toFixed(2)} Cr
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="ax-rtm-spectator-msg">
                    <div className="ax-rtm-spinner" />
                    <span>
                      <strong>{teamThemes[rtmOpportunity.highestBidder]?.name || rtmOpportunity.highestBidder}</strong> has the floor to submit a counter-bid... Time remaining: <strong>{rtmOpportunity.timeLeft}s</strong>.
                    </span>
                  </div>
                )
              )}

            {rtmOpportunity.phase === "RTM_FINAL_DECISION_PENDING" && (
  canActFinal ? (
    <div className="ax-rtm-final-section">

      <div className="ax-rtm-price-banner">
        <div>
          <small>
            {teamThemes[rtmOpportunity.highestBidder]?.short || rtmOpportunity.highestBidder} SET FINAL BID
          </small>
          <strong>
            ₹{(Number(rtmOpportunity.counterBidAmount || rtmOpportunity.highestBid) / 10000000).toFixed(2)} Cr
          </strong>
        </div>

        <div className="ax-rtm-cards-pill">
          FINAL RTM DECISION
        </div>
      </div>

      <div className="ax-rtm-actions">
        <button
          type="button"
          className="ax-rtm-btn ax-rtm-btn-match"
          onClick={() => handleRTMFinalChoice("MATCH")}
          disabled={isSubmittingRTM}
        >
          {isSubmittingRTM ? (
            <span className="ax-rtm-spinner" />
          ) : (
            <>✓ MATCH FINAL BID: ₹{(Number(rtmOpportunity.counterBidAmount || rtmOpportunity.highestBid) / 10000000).toFixed(2)} Cr</>
          )}
        </button>

        <button
          type="button"
          className="ax-rtm-btn ax-rtm-btn-decline"
          onClick={() => handleRTMFinalChoice("DECLINE")}
          disabled={isSubmittingRTM}
        >
          ✕ DECLINE (AWARD TO {rtmOpportunity.highestBidder})
        </button>
      </div>
    </div>
  ) : (
    <div className="ax-rtm-spectator-msg">
      <div className="ax-rtm-spinner" />
      <span>
        <strong>{teamThemes[rtmOpportunity.rtmTeam]?.name || rtmOpportunity.rtmTeam}</strong> is deciding whether to match final bid of <strong>₹{(Number(rtmOpportunity.counterBidAmount || rtmOpportunity.highestBid) / 10000000).toFixed(2)} Cr</strong>... Decision in <strong>{rtmOpportunity.timeLeft}s</strong>.
      </span>
    </div>
  )
)}
            </div>
          </div>
        );
      })()}

      {/* SOLD ANNOUNCEMENT (timed; clears itself after SOLD_CELEBRATION_MS) */}
      {soldBanner && (
        <div className="ax-sold" role="status" data-sale-id={soldBanner.anthemEventKey} style={{ "--team": teamThemes[soldBanner.team]?.primary || "#d9ac53" }}>
          <div className="ax-confetti" aria-hidden="true">
            {getFullscreenConfetti(soldBanner.team).map(piece => (
              <i key={piece.id} className={`ax-conf is-${piece.shape}`} style={piece.style} />
            ))}
          </div>
          <div className="ax-sold-card" style={{ "--team": teamThemes[soldBanner.team]?.primary || "#d9ac53" }}>
            {soldBanner.isRtm ? (
              <div className="ax-sold-stamp is-rtm">RTM WON</div>
            ) : soldBanner.rtmDecision === "DECLINED" ? (
              <div className="ax-sold-stamp is-rtm is-declined">RTM DECLINED</div>
            ) : (
              <div className="ax-sold-stamp">SOLD</div>
            )}
            <div className="ax-sold-body">
              <PlayerPhoto src={soldBanner.photo} name={soldBanner.player} className="is-sold" />
              <div className="ax-sold-info">
                <h2>{soldBanner.player}</h2>
                <span className="ax-sold-edition">{soldBanner.edition === '2026-mini' ? '2026 MINI AUCTION' : '2025 MEGA AUCTION'}</span>
                <p className="ax-sold-meta">
                  {soldBanner.role && <span>{soldBanner.role}</span>}
                  {soldBanner.country && <span>{getFlagEmoji(soldBanner.country)} {getShortCountry(soldBanner.country)}</span>}
                </p>
                {TEAM_SLOGANS[soldBanner.team] && (
                  <div className="ax-sold-slogan">
                    "{TEAM_SLOGANS[soldBanner.team]}"
                  </div>
                )}
                {soldBanner.isRtm && soldBanner.matchedFrom && (
                  <span className="ax-sold-rtm-note">
                    Matched {teamThemes[soldBanner.matchedFrom]?.name || soldBanner.matchedFrom}'s winning bid
                  </span>
                )}
                <div className="ax-sold-buyer">
                  <TeamLogo code={soldBanner.team} logo={teamThemes[soldBanner.team]?.logo} color={teamThemes[soldBanner.team]?.primary} size={44} />
                  <div>
                    <strong>{teamThemes[soldBanner.team]?.name || soldBanner.team}</strong>
                    {managerNamesByTeam[soldBanner.team] && <span>Manager: {managerNamesByTeam[soldBanner.team]}</span>}
                  </div>
                </div>
                <div className="ax-sold-price"><small>Final price</small>₹{(soldBanner.amount / 10000000).toFixed(2)} Cr</div>
                <GlobalRatingSummary rating={ratingForSold(soldBanner.player)} />
              </div>
            </div>
          </div>
        </div>
      )}

      {unsoldBanner && (
        <div className="ax-unsold" role="status" aria-live="polite">
          <div className="ax-unsold-card">
            <div className="ax-unsold-photo-wrap">
              <PlayerPhoto src={unsoldBanner.photo} name={unsoldBanner.player} className="is-unsold" />
            </div>
            <div className="ax-unsold-info">
              <span className="ax-unsold-stamp">UNSOLD</span>
              <h2>{unsoldBanner.player}</h2>
              <div className="ax-unsold-meta">
                {unsoldBanner.role && <span>{unsoldBanner.role}</span>}
                {unsoldBanner.country && <span>{getFlagEmoji(unsoldBanner.country)} {getShortCountry(unsoldBanner.country)}</span>}
              </div>
              {unsoldBanner.basePrice != null && <div className="ax-unsold-base-price">
                <small>Base price</small>
                <strong>₹{basePriceLakhsToCrores(unsoldBanner.basePrice).toFixed(2)} Cr</strong>
              </div>}
              <p>No valid bids were received for this player.</p>
            </div>
          </div>
        </div>
      )}

      {/* HEADER */}
      <header className="ax-header ax-header-minimal">
        <div className="ax-room" aria-label={`Room ID ${roomCode || "LIVE"}`}><span>Room ID</span><strong>{roomCode || "LIVE"}</strong></div>
        <span className={`ax-conn-pill ${connectionStatus === "connected" ? "is-online" : ""}`} aria-live="polite">
          <i aria-hidden="true" />
          {connectionStatus === "connected" ? "LIVE SYNC" : "RECONNECTING"}
        </span>
        {isHost && (
          <button
            type="button"
            className={`ax-chip ax-chip-host ${isPaused ? "is-paused" : ""}`}
            onClick={() => socket.emit("togglePauseRoom", { roomId: roomCode, pauseState: !isPaused })}
            title={isPaused ? "Resume auction" : "Pause auction"}
          >
            {isPaused ? "▶ Resume" : "⏸ Pause"}
          </button>
        )}

      {/* AUCTION ROADMAP (all sets, in auction order, from the MongoDB player pool) */}
      <div className="dropdown-container">
        <button
          type="button"
          className="ax-chip"
          aria-expanded={isSetDropdownOpen}
          onClick={() => {
            const nextState = !isSetDropdownOpen;
            setIsSetDropdownOpen(nextState);
            if (nextState) {
              fetchRoomPlayersPool();
              if (!expandedSetCode) {
                setExpandedSetCode(roadmap[liveSetIdx >= 0 ? liveSetIdx : 0]?.code || null);
              }
            }
          }}
          title="View upcoming sets and players"
        >
          Upcoming Sets &amp; Players <span aria-hidden="true">▾</span>
        </button>
        {!audioUnlocked && <button type="button" className="ax-chip" onClick={async () => { await handleEnableAudio(); setIsSoundMuted(false); }} title="Allow sold-player anthems and auction sounds">Enable Auction Sound</button>}

        {isSetDropdownOpen && (
          <>
            <div className="ax-pop-scrim" onClick={() => setIsSetDropdownOpen(false)} />
            <div className="ax-sets" role="dialog" aria-label="Auction roadmap">
              <div className="ax-sets-head">
                <div>
                  <span className="ax-sets-eyebrow">Auction roadmap</span>
                  <strong className="ax-sets-title">
                    {roadmap.filter(s => s.status !== "COMPLETED").length} sets remaining
                    <em> of {roadmap.length}</em>
                  </strong>
                </div>
                <button type="button" className="ax-sets-close" aria-label="Close roadmap" onClick={() => setIsSetDropdownOpen(false)}>✕</button>
              </div>

              <div className="ax-sets-progress" aria-hidden="true">
                <span style={{ width: `${roadmap.length ? Math.max(3, (Math.max(liveSetIdx, 0) / roadmap.length) * 100) : 0}%` }} />
              </div>

              {roadmap.length === 0 ? (
                <div className="ax-sets-loading" style={{ padding: "32px 16px", textAlign: "center", color: "var(--ink-3)", fontSize: "13px" }}>
                  Loading auction sets and player pool…
                </div>
              ) : (
                <ul className="ax-sets-list">
                  {roadmap.map((set) => {
                    const isExpanded = expandedSetCode === set.code;
                    const setPlayers = isExpanded ? getPlayersForSet(set.code, set.name) : [];
                    const statusClass = set.status.toLowerCase().replace(/\s+/g, "-");
                    return (
                      <li key={set.code} className={`ax-set is-${statusClass} ${isExpanded ? "is-open" : ""}`}>
                        <button
                          type="button"
                          className="ax-set-row"
                          aria-expanded={isExpanded}
                          ref={set.status === "CURRENT SET" || set.status === "LIVE" ? (el) => { if (el && !el.dataset.seen) { el.dataset.seen = "1"; el.scrollIntoView({ block: "nearest" }); } } : undefined}
                          onClick={() => setExpandedSetCode(isExpanded ? null : set.code)}
                        >
                          <span className="ax-set-code">{set.code}</span>
                          <span className="ax-set-text">
                            <span className="ax-set-name">{set.name || `Set ${set.code}`}</span>
                            <span className="ax-set-count">{set.count} total · {set.remainingCount} remaining</span>
                          </span>
                          <span className={`ax-set-status is-${statusClass}`}>{set.status}</span>
                          <span className="ax-set-caret" aria-hidden="true">▾</span>
                        </button>

                        {isExpanded && (
                          <div className="ax-set-drawer">
                            <div className="ax-set-summary" aria-label={`${set.name} player counts`}>
                              <span>{set.upcomingCount} upcoming</span><span>{set.liveCount} live</span>
                              <span>{set.soldCount} sold</span><span>{set.unsoldCount} unsold</span>
                            </div>
                            {setPlayers.length === 0 ? (
                              <p className="ax-empty">No players found for this set.</p>
                            ) : setPlayers.map((pl, idx) => {
                              const st = String(pl.status || "UPCOMING").toUpperCase();
                              return (
                                <div key={`${pl.name}-${idx}`} className="ax-set-player">
                                  <div className="ax-set-player-main">
                                    <span className="ax-set-player-name">{pl.name}</span>
                                    <span className="ax-set-player-sub">
                                      {[pl.role, pl.country, (pl.basePrice ?? pl.base) != null ? `Base ₹${basePriceLakhsToCrores(pl.basePrice ?? pl.base).toFixed(2)} Cr` : ""].filter(Boolean).join(" · ")}
                                    </span>
                                  </div>
                                  <span className={`ax-pill is-${st.toLowerCase().replace(/\s+/g, "-")}`}>
                                    {st === "SOLD" ? `SOLD${pl.winningTeam || pl.team ? ` · ${pl.winningTeam || pl.team}` : ""}` : st}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        )}
      </div>


        <div className="ax-header-spacer" />

        <div className="ax-pop-anchor">
          <button type="button" className="ax-chip" onClick={() => setIsSettingsOpen(v => !v)} aria-expanded={isSettingsOpen}>Settings</button>
          {isSettingsOpen && (
            <>
              <div className="ax-pop-scrim" onClick={() => setIsSettingsOpen(false)} />
              <div className="ax-pop" role="dialog" aria-label="Room settings">
                <div className="ax-pop-row">
                  <span>Bid timer</span>
                  <div className="ax-seg">
                    <button type="button" disabled={!isHost} className={bidTimerLimit === 6 ? "active" : ""} onClick={() => handleChangeTimerLimit(6)}>6s standard</button>
                    <button type="button" disabled={!isHost} className={bidTimerLimit === 10 ? "active" : ""} onClick={() => handleChangeTimerLimit(10)}>10s</button>
                    <button type="button" disabled={!isHost} className={bidTimerLimit === 5 ? "active" : ""} onClick={() => handleChangeTimerLimit(5)}>5s fast</button>
                  </div>
                </div>
                <button type="button" className="ax-pop-item" onClick={() => setIsSoundMuted(!isSoundMuted)}>{isSoundMuted ? "Unmute auction sounds" : "Mute auction sounds"}</button>
                <label className="ax-setting-toggle"><input type="checkbox" checked={countdownSoundEnabled} onChange={event => setCountdownSoundEnabled(event.target.checked)} /><span>Countdown chimes</span></label>
                <label className="ax-setting-toggle"><input type="checkbox" checked={celebrationSoundEnabled} onChange={event => setCelebrationSoundEnabled(event.target.checked)} /><span>Winning-team celebration</span></label>
                <button type="button" className="ax-pop-item" onClick={handleShareWhatsApp}>Share room on WhatsApp</button>
                <button type="button" className="ax-pop-item" onClick={handleCopyLink}>Copy room invite link</button>
                <button type="button" className="ax-pop-item" onClick={() => { setIsAllTeamsOpen(true); setIsSettingsOpen(false); }}>Standings table</button>
                <button type="button" className="ax-pop-item" onClick={() => { setIsCompletedSetsOpen(true); setIsSettingsOpen(false); }}>Sold / unsold log ({completedLogs.length})</button>
                <button type="button" className="ax-pop-item" onClick={() => { setShowCompletion(true); setIsSettingsOpen(false); }}>Auction completion & squads</button>
              </div>
            </>
          )}
        </div>

        <div className="ax-pop-anchor">
          <button type="button" className="ax-chip ax-chip-team-btn" onClick={() => setIsFranchiseOpen(v => !v)} aria-expanded={isFranchiseOpen} aria-haspopup="dialog" title="Open your franchise overview">
            <TeamLogo code={userTeam} logo={myTheme.logo} color={myTheme.primary} size={22} /><span>{userTeam} · ₹{userPurseCr} Cr</span><span aria-hidden="true">▾</span>
          </button>
          {isFranchiseOpen && <>
            <div className="ax-pop-scrim" onClick={() => setIsFranchiseOpen(false)} />
            <section className="ax-franchise-menu" role="dialog" aria-label={`${myTheme.name || userTeam} franchise overview`}>
              <div className="ax-franchise-menu-head" style={{ "--team": myTheme.primary }}>
                <TeamLogo code={userTeam} logo={myTheme.logo} color={myTheme.primary} size={42} />
                <div><strong>{myTheme.name || userTeam}</strong><span>Manager · {myManagerName}</span></div>
              </div>
              <div className="ax-franchise-menu-kpis">
                <div><small>Remaining purse</small><strong>₹{userPurseCr} Cr</strong></div>
                <div><small>Players purchased</small><strong>{userSquadList.length}</strong></div>
                <div><small>Overseas</small><strong>{userOverseas}</strong></div>
                <div><small>Squad size</small><strong>{userSquadList.length}/{FRANCHISE_SQUAD_LIMIT}</strong></div>
              </div>
              <div className={`ax-rtm-indicator ${rtmOpportunity?.active && String(rtmOpportunity.rtmTeam || "").toUpperCase() === String(userTeam || "").toUpperCase() ? "is-active" : ""}`}>
                <div className="ax-rtm-indicator-head"><strong>RTM cards</strong><span>{rtmCardsRemaining} available</span></div>
                <div className="ax-rtm-card-slots" role="list" aria-label={`${rtmCardsRemaining} RTM cards available for ${userTeam}`}>
                  {rtmCardSlots.map(card => <span key={card.number} role="listitem" className={`ax-rtm-card-slot is-${card.status}`} title={`Card ${card.number}: ${card.status === "unallocated" ? "not allocated by retention rules" : card.status}`} aria-label={`Card ${card.number}: ${card.status}`}><b>{card.number}</b><small>{card.status === "unallocated" ? "—" : card.status === "available" ? "READY" : "USED"}</small></span>)}
                </div>
                {selectedRetainedNames.length > 0 && <div className="ax-retained-list"><small>Retained players</small><span>{selectedRetainedNames.join(" · ")}</span></div>}
              </div>
              <div className="ax-franchise-menu-actions">
                <button type="button" onClick={() => { setActiveView("mysquad"); setIsFranchiseOpen(false); }}>My Squad</button>
                <button type="button" onClick={() => { setActiveView("xi"); setIsFranchiseOpen(false); }}>Playing XI</button>
              </div>
            </section>
          </>}
        </div>

        <div className="ax-pop-anchor">
          <button type="button" className="ax-chip" aria-expanded={isBoardOpen} onClick={() => setIsBoardOpen(v => !v)}>Teams</button>
          {isBoardOpen && <>
            <div className="ax-pop-scrim" onClick={() => setIsBoardOpen(false)} />
            <div className="ax-team-menu" role="dialog" aria-label="Choose a franchise to inspect">
              <div className="ax-team-menu-title">Franchises <span>Click to inspect</span></div>
              {teamsBoard.map(t => <button type="button" key={t.code} className={t.code === userTeam ? "is-mine" : ""} onClick={() => { setSelectedSquadTeam(t.code); setActiveView("allsquads"); setIsBoardOpen(false); }}>
                <TeamLogo code={t.code} logo={t.theme.logo} color={t.theme.primary} size={26} />
                <span className="ax-team-menu-main"><strong>{t.theme.short || t.code}{t.code === userTeam ? " · You" : ""}</strong><small>{t.squad.length}/{FRANCHISE_SQUAD_LIMIT} players</small></span>
                <span className="ax-team-menu-purse">{t.record ? toCr(t.record.purse) : "—"}</span>
              </button>)}
            </div>
          </>}
        </div>

      </header>

      {/* SECONDARY NAVIGATION */}
      <nav className="ax-nav" aria-label="Auction sections">
        {navItems.map(item => (
          <button
            key={item.key}
            type="button"
            className={activeView === item.key ? "active" : ""}
            aria-current={activeView === item.key ? "page" : undefined}
            onClick={() => handleNav(item.key)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <main className="ax-main">
        {activeView !== "live" && (
          <div className="ax-minibar">
            <PlayerPhoto src={playerPhotoUrl} name={pFullName} className="is-mini" />
            <div className="ax-minibar-text">
              <strong>{pFullName}</strong>
              <span>{currentBid === 0 ? "Base" : "Bid"} ₹{displayBidCr} Cr · {leadingTeam !== "None" ? `${leadingTeam} leads` : "no bids yet"}</span>
            </div>
            <AuctionTimer roomId={roomCode} onCommit={reportCountdownCommit} className="is-mini" />
            {renderRaiseButton(true)}
            {renderRTMButton(true)}
            {renderThinkTimeButton()}
            <button type="button" className="ax-ghost" onClick={() => setActiveView("live")}>Back to auction</button>
          </div>
        )}

        {/* ================= LIVE AUCTION ================= */}
        {activeView === "live" && (
          <div className="ax-live-grid">
            {/* CENTRE: PLAYER SPOTLIGHT */}
            <section className="ax-stage">
              <div className="ax-spotlight" style={{ "--lead": myTheme.primary }}>
                <AuctionTimerProgress roomId={roomCode} />

                <div className={`ax-statusline ${isPaused ? "is-paused" : ""} ${unsoldBanner ? "is-unsold" : ""}`}>
                  {isPaused && !soldBanner ? (
                    <>
                      <span><b>AUCTION PAUSED</b> {isHost ? "Resume when everyone is ready." : "Waiting for the host to resume."}</span>
                      {isHost && <button type="button" onClick={() => socket.emit("togglePauseRoom", { roomId: roomCode, pauseState: false })}>Resume</button>}
                    </>
                  ) : unsoldBanner ? (
                    <span><b>UNSOLD</b> {unsoldBanner.player} received no bids. Next player is up.</span>
                  ) : currentBid === 0 ? (
                    <span><b>Bidding open</b> Opening bid is the base price.</span>
                  ) : (
                    <span><b>{leadingTeam === userTeam ? "YOU HOLD THE BID" : "HIGHEST BIDDER"}</b> {setCode && `${setCode} · `}{teamThemes[leadingTeam]?.name || leadingTeam} at {toCr(currentBid)} · Sold {soldCount} · Unsold {unsoldCount}</span>
                  )}
                </div>

                <div className="ax-player">
                  <PlayerPhoto src={playerPhotoUrl} name={pFullName} className="is-spotlight" />
                  <div className="ax-player-info">
                    <div className="ax-badges">
                      <span className="ax-badge is-role">{currentPlayer.role || "Cricketer"}</span>
                      <span className="ax-badge">{getFlagEmoji(currentPlayer.country)} {getShortCountry(currentPlayer.country)}</span>
                      {isOverseasPlayer && <span className="ax-badge is-os">Overseas</span>}
                      {typeof cappedFlag === "boolean" && <span className="ax-badge">{cappedFlag ? "Capped" : "Uncapped"}</span>}
                    </div>
                    <h1 className={`ax-player-name ${pFullName.length > 22 ? "is-long" : ""}`}>{pFullName}</h1>
                    <dl className="ax-meta">
                      {Number(currentPlayer.age) > 0 && <div><dt>Age</dt><dd>{currentPlayer.age}</dd></div>}
                      <div><dt>Auction set</dt><dd>{setCode || "—"}{setLabelText ? ` · ${setLabelText}` : ""}</dd></div>
                      <div><dt>Base price</dt><dd>₹{basePriceLakhsToCrores(currentPlayer.basePrice).toFixed(2)} Cr</dd></div>
                    </dl>
                  </div>
                </div>

                <section className="ax-stats ax-stats-compact" aria-label="Player career statistics">
                  <header><h2>IPL CAREER</h2><span>{currentRoleBucket === "Bowlers" ? "BOWLING RECORD" : currentRoleBucket === "All-rounders" ? "ALL-ROUND RECORD" : "BATTING RECORD"}</span></header>
                  {compactStatEntries.length > 0 ? (
                    <dl className="ax-stat-grid ax-stat-grid-compact">
                      {compactStatEntries.slice(0, 4).map(([label, value]) => (
                        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                      ))}
                    </dl>
                  ) : (
                    <p className="ax-empty">Career statistics are not available for this player.</p>
                  )}
                </section>

                <details className="ax-full-stats">
                  <summary>View full player stats</summary>
                  {richStats.some(section => section.stats.some(([, value]) => value !== "N/A")) ? richStats.map(section => <div className="ax-full-stats-section" key={section.title}>
                    <h3>{section.title}</h3>
                    <dl>{section.stats.filter(([, value]) => value !== "N/A").map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
                  </div>) : <p className="ax-empty">No additional statistics are available for this player.</p>}
                </details>

                <section className={`ax-bid ${isPaused ? "is-paused" : ""}`} aria-label="Live bidding">
                  <div className="ax-bid-now" key={bidAnimKey}>
                    <span className="ax-bid-label">{currentBid === 0 ? "Base price" : "Current bid"}</span>
                    <span className="ax-bid-amount">₹{displayBidCr}<small>Cr</small></span>
                  </div>

                  <div className="ax-leader">
                    {leadingTeam !== "None" ? (
                      <>
                        <TeamLogo code={leadingTeam} logo={leadTheme.logo} color={leadTheme.primary} size={44} />
                        <div>
                          <span className="ax-leader-cap">Highest bidder</span>
                          <strong>{leadTheme.name}</strong>
                          {leadManager && <span className="ax-leader-mgr">{leadManager}</span>}
                        </div>
                      </>
                    ) : (
                      <div><span className="ax-leader-cap">Highest bidder</span><strong className="ax-muted">No bids yet</strong></div>
                    )}
                  </div>

                  <AuctionTimer roomId={roomCode} onCommit={reportCountdownCommit} />

                  <div className="ax-bid-actions">
                    <div className="ax-bid-buttons-row">
                      {renderPassButton()}
                      {renderRaiseButton()}
                      {renderRTMButton()}
                      {renderThinkTimeButton()}
                    </div>
                    {canForceUnsold && <button type="button" className="ax-force-unsold" onClick={handleForceUnsold} disabled={isForcingUnsold}>{isForcingUnsold ? 'RECOVERING…' : 'HOST MARK UNSOLD / FORCE UNSOLD'}</button>}
                    <div className="ax-bid-meta">
                      <span className="ax-step">{getBidStepLabel(currentBid)} · next {toCr(nextBidAmount)}</span>
                      <span>Your purse <b>₹{userPurseCr} Cr</b></span>
                      <span>Squad <b>{userSquadList.length}/{FRANCHISE_SQUAD_LIMIT}</b></span>
                      <span>Overseas <b>{userOverseas}/8</b></span>
                      {exceedsPurse && leadingTeam !== userTeam && <span className="ax-warn">Next bid is above your purse</span>}
                      {userTeamInfo && userSquadList.length >= FRANCHISE_SQUAD_LIMIT && <span className="ax-warn">Squad is full ({FRANCHISE_SQUAD_LIMIT}/{FRANCHISE_SQUAD_LIMIT})</span>}
                    </div>
                  </div>
                </section>
              </div>
            </section>

            <aside className="ax-live-sidebar" aria-label="Franchise purses and live bid history">
              <section className="ax-side-card">
                <div className="ax-side-card-head">
                  <h2>Franchise Purses</h2>
                  <span>{teamsBoard.length} TEAMS</span>
                </div>
                <div className="ax-purse-grid">
                  {teamsBoard.map(t => (
                    <div key={t.code} className={`ax-purse-tile ${t.code === userTeam ? "is-mine" : ""} ${t.code === leadingTeam ? "is-leading" : ""}`}>
                      <TeamLogo code={t.code} logo={t.theme.logo} color={t.theme.primary} size={26} />
                      <div className="ax-purse-tile-copy">
                        <strong>{t.code}{t.code === leadingTeam ? " · LEAD" : ""}</strong>
                        <small>{t.record ? toCr(t.record.purse) : "—"} · {t.squad.length}/25</small>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="ax-side-card">
                <div className="ax-side-card-head">
                  <h2>Bid History &amp; Feed</h2>
                  <span>{activityItems.length} EVENTS</span>
                </div>
                <ul className="ax-feed">
                  {activityItems.length === 0 ? (
                    <li className="ax-empty">Bids, sales and unsold events will appear here live.</li>
                  ) : (
                    activityItems.slice(-18).map(renderFeedItem)
                  )}
                </ul>
                <form className="ax-chatbox" onSubmit={handleSendChat}>
                  <input type="text" placeholder={`Message as ${myManagerName}…`} value={chatMessage} onChange={(e) => setChatMessage(e.target.value)} aria-label="Live room chat message" />
                  <button type="submit">Send</button>
                </form>
              </section>
            </aside>

          </div>
        )}

        {activeView === "rankings" && (
          <section className="ax-view ax-rankings-view">
            <h2 className="ax-view-title">Franchise rankings</h2>
            <p className="ax-note">Live average ratings update after squad changes. Unrated players are excluded.</p>
            <FranchiseRankingsPanel roomCode={roomCode} userTeam={userTeam} />
          </section>
        )}

        {/* ================= MY SQUAD ================= */}
        {activeView === "mysquad" && (
          <section className="ax-view">
            <h2 className="ax-view-title">My squad</h2>
            {allTeamsData.find(team => team.teamName === userTeam)?.seasonCaptain && <p className="ax-note">Season captain: <b>{allTeamsData.find(team => team.teamName === userTeam)?.seasonCaptain.playerName}</b></p>}
            <div className="ax-squad-switch" role="tablist" aria-label="Squad views">
              <button type="button" role="tab" aria-selected onClick={() => setActiveView("mysquad")}>My squad</button>
              <button type="button" role="tab" aria-selected={false} onClick={() => setActiveView("allsquads")}>All squads</button>
            </div>
            <div className="ax-kpis is-wide">
              <div><span>Squad size</span><b>{userSquadList.length}/{FRANCHISE_SQUAD_LIMIT}</b></div>
              <div><span>Purse left</span><b className="ax-green">₹{userPurseCr} Cr</b></div>
              <div><span>Overseas players</span><b>{userOverseas}</b></div>
            </div>
            <div className="ax-progress"><span style={{ width: `${Math.min(100, (userSquadList.length / FRANCHISE_SQUAD_LIMIT) * 100)}%` }} /></div>
            {renderRoleChips(userRoleCounts)}
            {renderSquadRows(userSquadList, myTheme.primary)}
          </section>
        )}

        {/* ================= ALL SQUADS ================= */}
        {activeView === "allsquads" && (
          <section className="ax-view">
            <h2 className="ax-view-title">All franchise squads</h2>
            <div className="ax-squad-switch" role="tablist" aria-label="Squad views">
              <button type="button" role="tab" aria-selected={false} onClick={() => setActiveView("mysquad")}>My squad</button>
              <button type="button" role="tab" aria-selected onClick={() => setActiveView("allsquads")}>All squads</button>
            </div>
            <div className="ax-team-picker" role="tablist">
              {teamsBoard.map(t => (
                <button key={t.code} type="button" role="tab" aria-selected={viewTeamCode === t.code} className={viewTeamCode === t.code ? "active" : ""} style={{ "--team": t.theme.primary }} onClick={() => setSelectedSquadTeam(t.code)}>
                  <TeamLogo code={t.code} logo={t.theme.logo} color={t.theme.primary} size={26} />{t.code}
                </button>
              ))}
            </div>
            <div className="ax-franchise-head" style={{ "--team": viewTeamTheme.primary }}>
              <TeamLogo code={viewTeamCode} logo={viewTeamTheme.logo} color={viewTeamTheme.primary} size={48} />
              <div>
                <strong>{viewTeamTheme.name || viewTeamCode}</strong>
                <span>{viewTeamCode === userTeam ? `Manager: ${myManagerName}` : (managerNamesByTeam[viewTeamCode] ? `Manager: ${managerNamesByTeam[viewTeamCode]}` : "Manager not connected")}</span>
                {viewTeamRecord?.seasonCaptain && <span>Season captain: {viewTeamRecord.seasonCaptain.playerName}</span>}
              </div>
            </div>
            <div className="ax-kpis is-wide">
              <div><span>Purse left</span><b className="ax-green">{viewTeamRecord ? toCr(viewTeamRecord.purse) : "—"}</b></div>
              <div><span>Players</span><b>{viewTeamSquad.length}/{FRANCHISE_SQUAD_LIMIT}</b></div>
              <div><span>Overseas</span><b>{viewTeamSquad.filter(p => isOverseasCountry(p?.country || p?.nationality)).length}</b></div>
            </div>
            {renderRoleChips(roleCounts(viewTeamSquad))}
            {renderSquadRows(viewTeamSquad, viewTeamTheme.primary)}
            <details className="ax-details">
              <summary>League standings overview</summary>
              <TeamDashboard teams={allTeamsData} />
            </details>
          </section>
        )}

        {/* ================= PLAYING XI ================= */}
        {activeView === "xi" && (
          <section className="ax-view ax-xi">
            <h2 className="ax-view-title">Playing XI</h2>
            <p className="ax-note">Selections are saved in this browser only. They are not synced to the server.</p>
            <div className="ax-kpis is-wide">
              <div><span>Selected</span><b>{safeXI.length}/11</b></div>
              <div><span>Overseas</span><b className={xiOverseas >= 4 ? "ax-warn-text" : ""}>{xiOverseas}/4</b></div>
              <div><span>Bowling options</span><b>{xiBowlingOptions}</b></div>
              <div><span>Wicketkeepers</span><b>{xiCounts.Wicketkeepers || 0}</b></div>
            </div>
            {renderRoleChips(xiCounts)}
            {xiNeeds.length > 0 && (
              <ul className="ax-needs">{xiNeeds.map(n => <li key={n}>{n}</li>)}</ul>
            )}
            {renderPlayingXIList(userSquadList)}
          </section>
        )}

        {/* ================= FRANCHISE HQ ================= */}
        {activeView === "hq" && (
          <section className="ax-view">
            <div className="ax-franchise-head" style={{ "--team": myTheme.primary }}>
              <TeamLogo code={userTeam} logo={myTheme.logo} color={myTheme.primary} size={56} />
              <div><strong>{myTheme.name || userTeam} · Franchise HQ</strong><span>Manager: {myManagerName}</span></div>
            </div>
            <div className="ax-kpis is-wide">
              <div><span>Purse left</span><b className="ax-green">₹{userPurseCr} Cr</b></div>
              <div><span>Squad size</span><b>{userSquadList.length}/{FRANCHISE_SQUAD_LIMIT}</b></div>
              <div><span>Overseas players</span><b>{userOverseas}</b></div>
              <div><span>Wicketkeepers</span><b>{userRoleCounts.Wicketkeepers || 0}</b></div>
              <div><span>Batting depth</span><b>{battingDepth}</b></div>
              <div><span>Bowling depth</span><b>{bowlingDepth}</b></div>
            </div>
            <div className="ax-progress"><span style={{ width: `${Math.min(100, (userSquadList.length / FRANCHISE_SQUAD_LIMIT) * 100)}%` }} /></div>

            <div className="ax-hq-grid">
              <div>
                <h3 className="ax-subhead">Squad gaps and targets</h3>
                <p className="ax-note">Suggested shape: 2 wicketkeepers, 6 batters, 4 all-rounders, 7 bowlers. This is a guide, not an auction rule.</p>
                {squadGaps.length === 0 ? <p className="ax-empty">Every role is at or above its suggested count.</p> : (
                  <ul className="ax-needs">{squadGaps.map(([role, n]) => <li key={role}>{role}: {n} more to reach target</li>)}</ul>
                )}
                {renderRoleChips(userRoleCounts)}
                <h3 className="ax-subhead">Playing XI</h3>
                {safeXI.length === 0 ? <p className="ax-empty">No XI selected yet. Pick one in the Playing XI tab.</p> : (
                  <ol className="ax-xi-list">{safeXI.map((p, i) => <li key={i}>{p?.playerName || p?.name}</li>)}</ol>
                )}
                <h3 className="ax-subhead">Bench ({benchList.length})</h3>
                {benchList.length === 0 ? <p className="ax-empty">Bench is empty.</p> : (
                  <p className="ax-bench-names">{benchList.map(p => p?.playerName || p?.name).join(", ")}</p>
                )}
                <button type="button" className="ax-intel-btn" onClick={() => setIsIntelOpen(v => !v)} aria-expanded={isIntelOpen}>
                  SQUAD INTELLIGENCE <span>{isIntelOpen ? "−" : "+"}</span>
                </button>
                {isIntelOpen && <div className="ax-intel"><SquadIntelligence roomCode={roomCode} userTeam={userTeam} /></div>}
              </div>
              <div>
                <h3 className="ax-subhead">Purchased squad</h3>
                {renderSquadRows(userSquadList, myTheme.primary)}
              </div>
            </div>
        </section>
      )}

        {activeView === "logs" && (
          <section className="ax-view ax-logs-view">
            <div className="ax-logs-heading">
              <div><h2 className="ax-view-title">Logs</h2><p>Live bids, room events and messages for this auction.</p></div>
              <button type="button" className="ax-ghost" onClick={() => setIsCompletedSetsOpen(true)}>Completed sets</button>
            </div>
            <aside className={`ax-side ${isSideCollapsed ? "is-collapsed" : ""}`}>
              <div className="ax-tabs">
                <div className="ax-tab-group" role="tablist" aria-label="Auction logs">
                  <button type="button" role="tab" aria-selected={activeBottomTab === "feed"} className={activeBottomTab === "feed" ? "active" : ""} onClick={() => { setActiveBottomTab("feed"); setIsSideCollapsed(false); }}>Activity <b>{activityItems.length}</b></button>
                  <button type="button" role="tab" aria-selected={activeBottomTab === "bids"} className={activeBottomTab === "bids" ? "active" : ""} onClick={() => { setActiveBottomTab("bids"); setIsSideCollapsed(false); }}>Bids <b>{bidItems.length}</b></button>
                  <button type="button" role="tab" aria-selected={activeBottomTab === "events"} className={activeBottomTab === "events" ? "active" : ""} onClick={() => { setActiveBottomTab("events"); setIsSideCollapsed(false); }}>Events <b>{roomEventItems.length}</b></button>
                  <button type="button" role="tab" aria-selected={activeBottomTab === "chat"} className={activeBottomTab === "chat" ? "active" : ""} onClick={() => { setActiveBottomTab("chat"); setIsSideCollapsed(false); }}>Chat <b>{chatItems.length}</b></button>
                </div>
                <button type="button" className="ax-panel-toggle" aria-expanded={!isSideCollapsed} onClick={() => setIsSideCollapsed(v => !v)}>{isSideCollapsed ? "Open" : "Hide"}</button>
              </div>
              <div className="ax-side-body">
                {activeBottomTab === "feed" && (
                  <>
                    <div className="ax-feed-head">{setCode || "Live auction"} · Sold {soldCount} · Unsold {unsoldCount} · Timer {bidTimerLimit}s</div>
                    <ul className="ax-feed" ref={feedEndRef}>{activityItems.length === 0 ? <li className="ax-empty">Bids, sales and unsold players will appear here.</li> : activityItems.map(renderFeedItem)}</ul>
                  </>
                )}
                {activeBottomTab === "bids" && <ul className="ax-feed" ref={feedEndRef}>{bidItems.length === 0 ? <li className="ax-empty">No bids have been placed yet.</li> : bidItems.map(renderFeedItem)}</ul>}
                {activeBottomTab === "events" && <ul className="ax-feed" ref={feedEndRef}>{roomEventItems.length === 0 ? <li className="ax-empty">Room events will appear here.</li> : roomEventItems.map(renderFeedItem)}</ul>}
                {activeBottomTab === "chat" && (
                  <>
                    <ul className="ax-feed" ref={feedEndRef}>{chatItems.length === 0 ? <li className="ax-empty">No messages yet. Say hello to the room.</li> : chatItems.map(renderFeedItem)}</ul>
                    <form className="ax-chatbox" onSubmit={handleSendChat}>
                      <input type="text" placeholder={`Message as ${myManagerName}…`} value={chatMessage} onChange={(e) => setChatMessage(e.target.value)} aria-label="Chat message" />
                      <button type="submit" aria-label="Send message">Send</button>
                    </form>
                  </>
                )}
              </div>
            </aside>
          </section>
        )}
    </main>

      {/* ALL FRANCHISES MODAL */}
      {isAllTeamsOpen && (
        <div className="aww-modal-overlay" onClick={() => setIsAllTeamsOpen(false)}>
          <div className="aww-modal" onClick={e => e.stopPropagation()}>
            <button className="aww-modal-close" onClick={() => setIsAllTeamsOpen(false)}>✕</button>
            <h2 className="modal-title">ALL FRANCHISES</h2>
            <div className="modal-scroll-area">
              <table className="franchise-table">
                <thead><tr><th>FRANCHISE</th><th>MANAGER</th><th>PURSE</th><th>SQUAD</th></tr></thead>
                <tbody>
                  {allTeamsData.map(t => (
                    <tr key={t.teamName}>
                      <td style={{ color: '#ffffff', fontWeight: 'bold' }}>
                        <span className="franchise-cell">
                          <span className="franchise-logo-wrap" style={{ "--team-color": teamThemes[t.teamName]?.primary || "#00e5ff" }}>
                            {teamThemes[t.teamName]?.logo && <img src={teamThemes[t.teamName].logo} alt="" className="table-logo" width="22" height="22" onError={e => { e.currentTarget.style.display = "none"; }} />}
                          </span>
                          <span>{t.teamName}</span>
                          <span className={connectedManagersList.includes(t.teamName) ? "online-dot" : "offline-dot"}></span>
                        </span>
                      </td>
                      <td>{t.teamName === userTeam ? myManagerName : (managerNamesByTeam[t.teamName] || "—")}</td>
                      <td>{(t.purse / 10000000).toFixed(2)} Cr</td>
                      <td>{t.squad?.length || 0}/25</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* COMPLETED SETS MODAL */}
      {isCompletedSetsOpen && (
        <div className="ax-modal-overlay" onClick={() => setIsCompletedSetsOpen(false)}>
          <div className="ax-modal" role="dialog" aria-modal="true" aria-label="Completed sets" onClick={e => e.stopPropagation()}>
            <header className="ax-modal-head">
              <div>
                <span className="ax-modal-eyebrow">Auction history</span>
                <h2 className="ax-modal-title">Completed sets</h2>
              </div>
              <button type="button" className="ax-modal-close" aria-label="Close" onClick={() => setIsCompletedSetsOpen(false)}>✕</button>
            </header>

            <div className="ax-modal-controls">
              <input
                type="search"
                aria-label="Search completed players"
                className="ax-modal-search"
                value={completedSearch}
                onChange={e => setCompletedSearch(e.target.value)}
                placeholder="Search player, team or set…"
              />
              <div className="ax-modal-filters">
                {["ALL", "SOLD", "UNSOLD"].map(status => (
                  <button
                    key={status}
                    type="button"
                    className={`ax-filter ${completedStatusFilter === status ? "active" : ""}`}
                    aria-pressed={completedStatusFilter === status}
                    onClick={() => setCompletedStatusFilter(status)}
                  >
                    {status === "ALL" ? "All players" : status === "SOLD" ? "Sold" : "Unsold"}
                  </button>
                ))}
                <span className="ax-modal-count">{normalizedCompletedLogs.length} players</span>
              </div>
            </div>

            <div className="ax-modal-body">
              {Object.keys(groupedCompletedLogs).length === 0 ? (
                <p className="ax-empty">{completedLogs.length ? "No players match this search." : "No players have been auctioned yet."}</p>
              ) : (
                Object.keys(groupedCompletedLogs).map(setName => (
                  <details key={setName} className="ax-acc" open>
                    <summary className="ax-acc-summary">
                      <span className="ax-acc-name">{setName}</span>
                      <span className="ax-acc-meta">{groupedCompletedLogs[setName].length} players</span>
                      <span className="ax-acc-caret" aria-hidden="true">▾</span>
                    </summary>
                    <ul className="ax-acc-list">
                      {groupedCompletedLogs[setName].map((log, i) => (
                        <li key={`${log.player}-${i}`} className="ax-log-row">
                          <span className="ax-log-player">{log.player}</span>
                          {log.status === "SOLD" ? (
                            <span className="ax-log-result">
                              <span className="ax-pill is-sold">SOLD</span>
                              <span className="ax-log-team">
                                <TeamLogo code={log.team} logo={teamThemes[log.team]?.logo} color={teamThemes[log.team]?.primary} size={20} />
                                {log.team}
                              </span>
                              <b className="ax-log-price">₹{((Number(log.amount) || 0) / 10000000).toFixed(2)} Cr</b>
                            </span>
                          ) : (
                            <span className="ax-log-result"><span className="ax-pill is-unsold">UNSOLD</span></span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <footer className="ax-footer">
        <span>Made with ❤️ by <strong>CHINMAY N</strong></span>
        <nav className="ax-footer-nav" aria-label="Auction page navigation">
          {navItems.filter(item => ["mysquad", "live", "rankings", "hq", "trades", "logs"].includes(item.key)).map(item => <button type="button" key={item.key} className={activeView === item.key ? "active" : ""} aria-current={activeView === item.key ? "page" : undefined} onClick={() => handleNav(item.key)}><i aria-hidden="true">{item.icon}</i><span>{item.label}</span></button>)}
        </nav>
        <button type="button" className="ax-link" onClick={() => setShowDevModal(true)}>System Info</button>
      </footer>

      {showDevModal && (
        <div className="aww-modal-overlay" onClick={() => setShowDevModal(false)}>
          <div className="aww-modal" onClick={e => e.stopPropagation()}>
            <button className="aww-modal-close" onClick={() => setShowDevModal(false)}>✕</button>
            <h2 className="modal-title">CHINMAY N</h2>
            <h4 className="modal-subtitle">LEAD ARCHITECT & DEVELOPER</h4>
            <p className="modal-quote">"Strategize. Bid. Dominate. Build the Ultimate Franchise."</p>
          </div>
        </div>
      )}
      {showCompletion && <AuctionCompletionDashboard roomCode={roomCode} isHost={isHost} onClose={() => setShowCompletion(false)} />}
    </div>
  );
}

export default AuctionPage;
