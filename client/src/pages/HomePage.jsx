import { useState, useRef, useEffect } from "react";
import { ArrowRight, Gavel, ShieldCheck, Sparkles, Swords, Users } from "lucide-react";
import api from "../services/api";
import socket from "../services/socket";
import { applyRoomSession, saveRoomSession } from "../services/roomSession";
import {
  DarkModal,
  GlassCard,
  PageBackground,
  PrimaryButton,
  SecondaryButton,
  StatusBadge
} from "../components/ui";
import "./HomePage.css";

const IPL_FRANCHISES = [
  { code: "CSK", name: "Chennai", full: "Chennai Super Kings", chant: "WHISTLE PODU", color: "#F5A623", logo: "/logos/csk.png" },
  { code: "MI", name: "Mumbai", full: "Mumbai Indians", chant: "AALA RE", color: "#1E6FD9", logo: "/logos/mi_official.png" },
  { code: "RCB", name: "Bangalore", full: "RC Bengaluru", chant: "PLAY BOLD", color: "#E11D48", logo: "/logos/rcb_official.png" },
  { code: "KKR", name: "Kolkata", full: "Kolkata Knight Riders", chant: "KORBO LORBO JEETBO", color: "#7B3FC4", logo: "/logos/kkr.png" },
  { code: "SRH", name: "Hyderabad", full: "Sunrisers Hyderabad", chant: "ORANGE ARMY", color: "#EA580C", logo: "/logos/srh.png" },
  { code: "RR", name: "Rajasthan", full: "Rajasthan Royals", chant: "HALLA BOL", color: "#F472B6", logo: "/logos/rr.png" },
  { code: "DC", name: "Delhi", full: "Delhi Capitals", chant: "ROAR MACHA", color: "#2563EB", logo: "/logos/dc.png" },
  { code: "GT", name: "Gujarat", full: "Gujarat Titans", chant: "AAVA DE", color: "#3B6FD4", logo: "/logos/gt.png" },
  { code: "LSG", name: "Lucknow", full: "Lucknow Super Giants", chant: "AB APNI BAARI HAI", color: "#38BDF8", logo: "/logos/lsg.png" },
  { code: "PBKS", name: "Punjab", full: "Punjab Kings", chant: "SADDA PUNJAB", color: "#EF4444", logo: "/logos/pbks.png" }
];

const REMOTE_LOGOS = {
  CSK: "https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313421.logo.png",
  DC: "https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313422.logo.png",
  GT: "https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/334700/334707.png",
  KKR: "https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313419.logo.png",
  LSG: "https://images.seeklogo.com/logo-png/46/1/lucknow-super-giants-logo-png_seeklogo-465449.png",
  MI: "https://upload.wikimedia.org/wikipedia/en/thumb/c/cd/Mumbai_Indians_Logo.svg/500px-Mumbai_Indians_Logo.svg.png",
  PBKS: "https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/317000/317003.png",
  RCB: "https://upload.wikimedia.org/wikipedia/en/thumb/d/d4/Royal_Challengers_Bengaluru_Logo.svg/500px-Royal_Challengers_Bengaluru_Logo.svg.png",
  RR: "https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313423.logo.png",
  SRH: "https://upload.wikimedia.org/wikipedia/en/thumb/5/51/Sunrisers_Hyderabad_Logo.svg/500px-Sunrisers_Hyderabad_Logo.svg.png"
};

const AUCTIONS = [
  {
    id: "mega",
    title: "IPL 2025 Mega Auction",
    blurb: "Official IPL 2025 Mega Auction rules, retention slabs, and full player pool.",
    rules: [
      { key: "purse", label: "Starting purse", value: "₹120 Cr" },
      { key: "squad", label: "Maximum squad", value: "25" },
      { key: "minsquad", label: "Minimum squad", value: "18" },
      { key: "overseas", label: "Overseas limit", value: "8" },
      { key: "rtm", label: "RTM cards", value: "2" }
    ]
  },
  {
    id: "mini",
    title: "IPL 2026 Mini Auction",
    blurb: "Official 2026 auction catalog with supplied franchise retentions and deducted purses.",
    rules: [
      { key: "purse", label: "Starting purse", value: "₹125 Cr · retained salaries deducted" },
      { key: "squad", label: "Auction players", value: "350" },
      { key: "minsquad", label: "Retained players", value: "163" }
    ]
  }
];

const QUICK_RULE_KEYS = ["purse", "squad", "overseas", "rtm"];
const STEPS = ["Choose Auction Edition", "Retention Setup", "Select Franchise", "Create Room"];
const STEP_SUBTITLES = {
  1: "Choose the season and auction type for this room.",
  2: "Review the selected edition's retention setup.",
  3: "Choose the franchise you will manage in the auction.",
  4: "Check the details, then create a room or join one."
};

const FEATURE_HIGHLIGHTS = [
  {
    icon: Gavel,
    title: "Live Bidding Engine",
    description: "Server-synchronized auction timer, increment slabs, and instant multi-stage RTM adjudication."
  },
  {
    icon: ShieldCheck,
    title: "Retention & RTM",
    description: "Full 2025 Mega retention slabs, custom 2024 builders, and 2026 Mini supplied rosters."
  },
  {
    icon: Sparkles,
    title: "Squad Intelligence",
    description: "Real-time balance diagnostics, franchise rankings, and post-auction Playing XI analysis."
  },
  {
    icon: Swords,
    title: "Trade Centre",
    description: "Propose, review, and settle multi-player franchise trades with optional cash adjustments."
  }
];

const ICON_PATHS = {
  purse: ["M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1", "M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"],
  squad: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
  minsquad: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M17 8h5"],
  overseas: ["M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"],
  rtm: ["M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z", "M13 5v2M13 17v2M13 11v2"],
  format: ["M6 4h12v5a6 6 0 0 1-12 0z", "M6 6H3c0 3 1.5 4.5 3.5 5", "M18 6h3c0 3-1.5 4.5-3.5 5", "M12 15v4", "M8 21h8"],
  manager: ["M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2", "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"],
  live: ["M4.9 19.1a10 10 0 0 1 0-14.2", "M7.8 16.2a6 6 0 0 1 0-8.4", "M16.2 7.8a6 6 0 0 1 0 8.4", "M19.1 4.9a10 10 0 0 1 0 14.2", "M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"]
};

function RuleIcon({ name, size = 18 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

const teamVars = (team) => ({
  "--team": team.color,
  "--team-soft": `${team.color}26`,
  "--team-line": `${team.color}73`
});

function MonochromeBackground() {
  return (
    <svg className="hp-gear-pattern" width="100%" height="100%" focusable="false" aria-hidden="true">
      <defs>
        <pattern id="hp-p-gear" width="560" height="520" patternUnits="userSpaceOnUse" patternTransform="rotate(-8)">
          <g className="hp-gear" transform="translate(60 40) rotate(28)">
            <rect x="-6" y="0" width="12" height="70" rx="5" />
            <path d="M-4 12h8M-4 24h8M-4 36h8M-4 48h8" />
            <path d="M-6 70 L-20 82 L-20 250 Q0 266 20 250 L20 82 L6 70 Z" />
            <path d="M0 96 V236" />
          </g>
          <g className="hp-gear" transform="translate(300 60)">
            <path d="M0 14 V150M26 14 V150M52 14 V150" />
            <path d="M-4 10 h28M26 10 h30" />
            <path d="M-10 156 h72" />
          </g>
          <g className="hp-gear" transform="translate(440 250)">
            <path d="M-50 20 Q-50 -42 0 -46 Q52 -44 54 14 L54 26 L-56 26 Z" />
            <path d="M-56 26 L-62 34 L58 34" />
            <path d="M-30 34 V64 Q0 76 34 64 V34M-30 48 H34M-2 34 V72" />
          </g>
          <g className="hp-gear" transform="translate(380 390) rotate(-12)">
            <rect x="-26" y="-60" width="52" height="150" rx="20" />
            <path d="M-9 -54 V84M9 -54 V84" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#hp-p-gear)" />
    </svg>
  );
}

const LOGO_OUT = 256;
const logoCache = new Map();
const logoJobs = new Map();

function cleanLogoImage(img) {
  const scale = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const image = ctx.getImageData(0, 0, w, h);
  const px = image.data;

  const isWhite = (p) => {
    const i = p * 4;
    const mn = Math.min(px[i], px[i + 1], px[i + 2]);
    const mx = Math.max(px[i], px[i + 1], px[i + 2]);
    return px[i + 3] > 200 && mn >= 226 && mx - mn <= 30;
  };
  const isClear = (p) => px[p * 4 + 3] < 10;

  const border = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) border.push(y * w, y * w + w - 1);
  const whiteEdge = border.filter(isWhite).length;
  if (whiteEdge / border.length > 0.4) {
    const removed = new Uint8Array(w * h);
    const stack = [];
    for (const p of border) {
      if (!removed[p] && (isWhite(p) || isClear(p))) { removed[p] = 1; stack.push(p); }
    }
    while (stack.length) {
      const p = stack.pop();
      px[p * 4 + 3] = 0;
      const x = p % w;
      const y = (p - x) / w;
      const next = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const n of next) {
        if (n >= 0 && !removed[n] && (isWhite(n) || isClear(n))) { removed[n] = 1; stack.push(n); }
      }
    }
    for (let p = 0; p < w * h; p++) {
      if (removed[p]) continue;
      const x = p % w;
      const touches = (x > 0 && removed[p - 1]) || (x < w - 1 && removed[p + 1]) || (p >= w && removed[p - w]) || (p < w * (h - 1) && removed[p + w]);
      if (!touches) continue;
      const i = p * 4;
      const mn = Math.min(px[i], px[i + 1], px[i + 2]);
      const mx = Math.max(px[i], px[i + 1], px[i + 2]);
      if (mx - mn > 60) continue;
      const lightness = Math.min(1, Math.max(0, (mn - 150) / 76));
      px[i + 3] = Math.round(px[i + 3] * (1 - lightness));
    }
    ctx.putImageData(image, 0, 0);
  }

  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (px[(y * w + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const cx = (minX + maxX + 1) / 2;
  const cy = (minY + maxY + 1) / 2;
  let r2 = 0;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (px[(y * w + x) * 4 + 3] > 24) {
        const dx = Math.abs(x + 0.5 - cx) + 0.5;
        const dy = Math.abs(y + 0.5 - cy) + 0.5;
        const d = dx * dx + dy * dy;
        if (d > r2) r2 = d;
      }
    }
  }
  const fit = LOGO_OUT / 2 / Math.sqrt(r2);
  const out = document.createElement("canvas");
  out.width = LOGO_OUT;
  out.height = LOGO_OUT;
  const octx = out.getContext("2d");
  octx.imageSmoothingQuality = "high";
  octx.drawImage(canvas, LOGO_OUT / 2 - cx * fit, LOGO_OUT / 2 - cy * fit, w * fit, h * fit);
  return out.toDataURL("image/png");
}

function processLogo(src) {
  if (logoJobs.has(src)) return logoJobs.get(src);
  const job = new Promise((resolve) => {
    const done = (value) => {
      logoCache.set(src, value);
      resolve(value);
    };
    if (typeof window === "undefined" || !src) return done(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      let value = null;
      try {
        value = cleanLogoImage(img);
      } catch {
        value = null;
      }
      done(value);
    };
    img.onerror = () => done(null);
    img.src = src;
  });
  logoJobs.set(src, job);
  return job;
}

function useCleanLogo(src) {
  const [result, setResult] = useState(() => ({ src, ready: logoCache.has(src), url: logoCache.get(src) || null }));
  useEffect(() => {
    let alive = true;
    if (logoCache.has(src)) {
      setResult({ src, ready: true, url: logoCache.get(src) || null });
      return undefined;
    }
    processLogo(src).then((url) => {
      if (alive) setResult({ src, ready: true, url: url || null });
    });
    return () => { alive = false; };
  }, [src]);
  if (result.src !== src) return { ready: logoCache.has(src), url: logoCache.get(src) || null };
  return result;
}

function TeamMark({ team, size = 36, broken, onError }) {
  const [useRemote, setUseRemote] = useState({});
  const remote = REMOTE_LOGOS[team.code];
  const src = useRemote[team.code] && remote ? remote : team.logo;
  const logo = useCleanLogo(src);
  return (
    <span className="hp-team-mark" style={{ width: size, height: size }}>
      {!broken ? (
        <img
          src={logo.url || src}
          alt=""
          draggable="false"
          className={`${logo.url ? "is-fitted" : ""} ${logo.ready ? "is-ready" : ""}`}
          onError={() => {
            if (remote && src !== remote) {
              setUseRemote((prev) => ({ ...prev, [team.code]: true }));
            } else if (onError) {
              onError(team.code);
            }
          }}
        />
      ) : (
        <span>{team.code}</span>
      )}
    </span>
  );
}

function HomePage({
  auctionType,
  setAuctionType,
  retentionMode,
  setRetentionMode,
  userTeam,
  setUserTeam,
  setRoomCode,
  setIsHost,
  setScreen,
  publicRooms = []
}) {
  const [internalRetentionMode, setInternalRetentionMode] = useState("OFFICIAL_2025");
  const effectiveRetentionMode = retentionMode || internalRetentionMode;
  const setEffectiveRetentionMode = setRetentionMode || setInternalRetentionMode;

  const [isStarting, setIsStarting] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [brokenLogos, setBrokenLogos] = useState({});
  const [managerName, setManagerName] = useState(() => {
    try { return localStorage.getItem("ipl_manager_name") || ""; } catch { return ""; }
  });
  const [roomName] = useState("");
  const [timerLimit] = useState(6);
  const [allowCashTrades, setAllowCashTrades] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState(() => {
    try {
      return (new URLSearchParams(window.location.search).get("room") || "").trim().toUpperCase();
    } catch {
      return "";
    }
  });
  const [showDevModal, setShowDevModal] = useState(false);
  const [nameError, setNameError] = useState(false);
  const nameInputRef = useRef(null);
  const joinInputRef = useRef(null);
  const stageRef = useRef(null);

  const hasInviteCodeInUrl = Boolean(
    (() => {
      try {
        return new URLSearchParams(window.location.search).get("room");
      } catch {
        return false;
      }
    })()
  );

  const [step, setStep] = useState(hasInviteCodeInUrl ? 3 : 1);
  const [maxStep, setMaxStep] = useState(hasInviteCodeInUrl ? 3 : 1);

  useEffect(() => {
    setMaxStep((m) => Math.max(m, step));
  }, [step]);

  const saveManagerIdentity = (roomId, teamCode) => {
    const cleanName = managerName.trim() || "Manager";
    try {
      localStorage.setItem("ipl_manager_name", cleanName);
      if (roomId && teamCode) {
        const mapKey = `roomManagers_${roomId}`;
        const existing = JSON.parse(localStorage.getItem(mapKey) || "{}");
        existing[teamCode] = cleanName;
        localStorage.setItem(mapKey, JSON.stringify(existing));
      }
    } catch {}
    return cleanName;
  };

  const handleCreateRoom = async () => {
    if (isStarting) return;
    if (!managerName.trim()) {
      return alert("Please enter your Manager Name first!");
    }
    setIsStarting(true);
    try {
      const cleanName = saveManagerIdentity("", userTeam);
      const response = await api.post("/start", {
        hostTeam: userTeam,
        managerName: cleanName,
        auctionType,
        edition: auctionType === "mini" ? "2026-mini" : "2025-mega",
        ...(auctionType === "mini" ? { miniPursePolicy: "125cr-minus-retained" } : {}),
        retentionMode: auctionType === "mega" ? effectiveRetentionMode : null,
        roomName: roomName.trim() || `${selectedAuction.title} · ${cleanName}`,
        timerLimit: Number(timerLimit),
        allowCashTrades
      });
      const createdRoom = response.data.roomId;
      sessionStorage.setItem("ipl_room_code", createdRoom);
      sessionStorage.setItem("ipl_session_token", response.data.sessionToken || "");
      sessionStorage.setItem("ipl_user_team", userTeam);
      sessionStorage.setItem("ipl_manager_name", cleanName);
      sessionStorage.setItem("ipl_is_host", "true");
      applyRoomSession(saveRoomSession({ roomCode: createdRoom, teamCode: userTeam, managerName: cleanName, sessionToken: response.data.sessionToken, isHost: true }));
      saveManagerIdentity(createdRoom, userTeam);
      socket.emit("triggerBanner", {
        roomId: createdRoom,
        syncManager: { teamCode: userTeam, managerName: cleanName }
      });
      setRoomCode(createdRoom);
      setIsHost(true);
      if (auctionType === "mega" && effectiveRetentionMode === "CUSTOM_2024") {
        setScreen("retention");
      } else {
        setScreen("lobby");
      }
    } catch (error) {
      alert(error.response?.data?.message || error.message || "Failed to create room. Please check the backend connection.");
      setIsStarting(false);
    }
  };

  const handleJoinRoom = async () => {
    if (!managerName.trim()) {
      return alert("Please enter your Manager Name first!");
    }
    if (joinCodeInput.trim().length !== 6) {
      return alert("Please enter a valid 6-character Room Code.");
    }
    if (isJoining) return;
    setIsJoining(true);
    const formattedCode = joinCodeInput.trim().toUpperCase();
    try {
      const cleanName = saveManagerIdentity(formattedCode, userTeam);
      const claimRes = await api.post("/claim-team", { roomId: formattedCode, teamName: userTeam, managerName: cleanName });
      sessionStorage.setItem("ipl_room_code", formattedCode);
      sessionStorage.setItem("ipl_session_token", claimRes.data.sessionToken || "");
      sessionStorage.setItem("ipl_user_team", userTeam);
      sessionStorage.setItem("ipl_manager_name", cleanName);
      sessionStorage.setItem("ipl_is_host", "false");
      applyRoomSession(saveRoomSession({ roomCode: formattedCode, teamCode: userTeam, managerName: cleanName, sessionToken: claimRes.data.sessionToken }));
      socket.emit("triggerBanner", {
        roomId: formattedCode,
        syncManager: { teamCode: userTeam, managerName: cleanName }
      });
      setRoomCode(formattedCode);
      setIsHost(false);
      window.history.replaceState({}, "", window.location.pathname);
      const isCustomRetention =
        claimRes.data?.auctionType === "mega" &&
        claimRes.data?.retentionMode === "CUSTOM_2024" &&
        !claimRes.data?.retentionFinalized;

      if (isCustomRetention) {
        setScreen("retention");
      } else {
        setScreen("lobby");
      }
    } catch (error) {
      alert(error.response?.data?.message || "Error joining room. Check your code or pick another franchise.");
      setIsJoining(false);
    }
  };

  const selectedTeamMeta = IPL_FRANCHISES.find((t) => t.code === userTeam) || IPL_FRANCHISES[0];
  const selectedAuction = AUCTIONS.find((a) => a.id === auctionType) || AUCTIONS[0];
  const quickRules = selectedAuction.rules.filter((r) => QUICK_RULE_KEYS.includes(r.key));
  const displayName = managerName.trim() || "Manager";
  const markBroken = (code) => setBrokenLogos((prev) => ({ ...prev, [code]: true }));
  const codeLen = joinCodeInput.trim().length;
  const hasRooms = Array.isArray(publicRooms) && publicRooms.length > 0;

  const continueFromFranchise = () => {
    if (!managerName.trim()) {
      setNameError(true);
      nameInputRef.current?.focus();
      return;
    }
    setStep(4);
  };

  const goToStep = (n) => {
    if (n === step || n > maxStep) return;
    if (n === 4 && !managerName.trim()) {
      setStep(3);
      setNameError(true);
      return;
    }
    setStep(n);
  };

  const useRoomFromList = (roomId) => {
    setJoinCodeInput(String(roomId).toUpperCase());
    if (step < 4) {
      setStep(3);
    } else {
      joinInputRef.current?.focus();
    }
  };

  const jumpToHost = () => {
    setStep(1);
    stageRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const jumpToJoin = () => {
    if (!managerName.trim()) {
      setStep(3);
      setMaxStep((m) => Math.max(m, 3));
      stageRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      setTimeout(() => nameInputRef.current?.focus(), 200);
    } else {
      setMaxStep(4);
      setStep(4);
      stageRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      setTimeout(() => joinInputRef.current?.focus(), 200);
    }
  };

  const stepIndex = step - 1;
  const progressPct = (stepIndex / (STEPS.length - 1)) * 100;
  const retentionLabel = auctionType === "mini"
    ? "Supplied IPL 2026 retained players"
    : effectiveRetentionMode === "CUSTOM_2024"
      ? "Custom IPL 2024 Strategy"
      : "Official IPL 2025 Retentions";

  const renderRuleLine = (rules) => (
    <dl className="hp-ruleline">
      {rules.map((r) => (
        <div className="hp-ruleline-item" key={r.key}>
          <span className="hp-ruleline-icon" aria-hidden="true"><RuleIcon name={r.key} size={16} /></span>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );

  return (
    <PageBackground className="hp-screen" id="top">
      <MonochromeBackground />

      <div className="hp-shell">
        <nav className="hp-nav" aria-label="Main navigation">
          <a className="hp-brand" href="#top" aria-label="CrickAuction IPL Auction Simulator home">
            <span className="hp-brand-mark">CA</span>
            <span className="hp-brand-name">CrickAuction</span>
          </a>
          <div className="hp-nav-links">
            <a className="hp-nav-link" href="#top" aria-current="page">Home</a>
            <button type="button" className="hp-nav-link" onClick={() => setShowDevModal(true)}>About</button>
          </div>
          <StatusBadge variant={hasRooms ? "live" : "default"} dot>
            {hasRooms ? `${publicRooms.length} live room${publicRooms.length === 1 ? "" : "s"}` : "Season 2025 · 2026"}
          </StatusBadge>
        </nav>

        <section className="hp-hero" aria-label="CrickAuction platform overview">
          <div className="hp-hero-copy">
            <StatusBadge variant="live" dot>MONOCHROME BROADCAST ARENA</StatusBadge>
            <h1 className="hp-hero-title">Command Every Bid. Build Your Franchise.</h1>
            <p className="hp-hero-desc">
              Real-time multiplayer IPL auction simulator with live bidding timers, Right to Match adjudication, retention strategy builders, squad analytics, and franchise trading.
            </p>
            <div className="hp-hero-actions">
              <PrimaryButton onClick={jumpToHost}>
                Host an Auction <ArrowRight size={16} />
              </PrimaryButton>
              <SecondaryButton onClick={jumpToJoin}>
                <Users size={16} /> Join with Room Code
              </SecondaryButton>
            </div>
          </div>

          <div className="hp-hero-metrics" aria-label="Platform highlights">
            <div className="hp-hero-stat">
              <span>FRANCHISES</span>
              <strong>10 Teams</strong>
            </div>
            <div className="hp-hero-stat">
              <span>EDITIONS</span>
              <strong>2025 &amp; 2026</strong>
            </div>
            <div className="hp-hero-stat">
              <span>MAX PURSE</span>
              <strong>₹125 Cr</strong>
            </div>
            <div className="hp-hero-stat">
              <span>SYNC ENGINE</span>
              <strong>Real-Time</strong>
            </div>
          </div>
        </section>

        <ol className="hp-stepper" aria-label="Progress" style={{ "--progress": `${progressPct}%` }}>
          <span className="hp-stepper-track" aria-hidden="true"><span className="hp-stepper-fill" /></span>
          {STEPS.map((label, i) => {
            const n = i + 1;
            const state = n < step ? "is-done" : n === step ? "is-active" : n <= maxStep ? "is-visited" : "";
            const locked = n === step || n > maxStep;
            return (
              <li key={label} className={`hp-step ${state}`} aria-current={n === step ? "step" : undefined}>
                <button
                  type="button"
                  className="hp-step-btn"
                  disabled={locked}
                  onClick={() => goToStep(n)}
                  title={!locked ? `Go to ${label}` : undefined}
                  aria-label={!locked ? `Step ${n}: ${label}. Go to this step` : undefined}
                >
                  <span className="hp-step-num">
                    {n < step ? (
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                    ) : (
                      `0${n}`
                    )}
                  </span>
                  <span className="hp-step-label">{label}</span>
                </button>
              </li>
            );
          })}
        </ol>

        {hasInviteCodeInUrl && (
          <div className="hp-invite-banner" role="status">
            <span className="hp-live-dot is-on" aria-hidden="true" />
            Invite for room <strong>{joinCodeInput}</strong> detected. Enter your name and pick a franchise to join.
          </div>
        )}

        <section className="hp-stage" ref={stageRef} aria-live="polite">
          <div className={`hp-stage-body is-step-${step}`} key={step}>
            <div className="hp-stage-head">
              <span className="hp-stage-count">Step {`0${step}`} <i>/ 04</i></span>
              <h2 className="hp-stage-title">
                {step === 1 && "Choose your auction edition"}
                {step === 2 && (auctionType === "mini" ? "IPL 2026 retained rosters" : "Choose your retention mode")}
                {step === 3 && "Select your franchise"}
                {step === 4 && "Review and create your room"}
              </h2>
              <p className="hp-stage-sub">{STEP_SUBTITLES[step]}</p>

              {step === 1 && (
                <PrimaryButton onClick={() => setStep(2)}>
                  Continue
                </PrimaryButton>
              )}
              {step === 2 && (
                <PrimaryButton onClick={() => setStep(3)}>
                  Continue to Franchise
                </PrimaryButton>
              )}
              {step === 3 && (
                <PrimaryButton onClick={continueFromFranchise}>
                  Continue
                </PrimaryButton>
              )}
              {step === 4 && (
                <SecondaryButton size="sm" onClick={() => setStep(3)}>
                  ← Change franchise
                </SecondaryButton>
              )}
            </div>

            <div className="hp-stage-main">
              {step === 1 && (
                <div className="hp-options" role="radiogroup" aria-label="Auction edition">
                  {AUCTIONS.map((auction, i) => {
                    const chosen = auctionType === auction.id;
                    return (
                      <button
                        key={auction.id}
                        type="button"
                        role="radio"
                        aria-checked={chosen}
                        className={`hp-option ${chosen ? "is-selected" : ""}`}
                        onClick={() => setAuctionType(auction.id)}
                      >
                        <span className="hp-option-top">
                          <span className="hp-option-index">{`0${i + 1}`}</span>
                          <span className="hp-option-state">{chosen ? "Selected" : "Select"}</span>
                        </span>
                        <span className="hp-option-icon" aria-hidden="true"><RuleIcon name="format" size={22} /></span>
                        <strong className="hp-option-title">{auction.title}</strong>
                        <small className="hp-option-blurb">{auction.blurb}</small>
                        <span className="hp-option-facts">
                          {auction.rules.slice(0, 3).map((r) => (
                            <span key={r.key}><b>{r.value}</b> {r.label}</span>
                          ))}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {step === 2 && (
                <div className="hp-retention">
                  {auctionType === "mega" ? (
                    <div className="hp-options" role="radiogroup" aria-label="Retention mode">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={effectiveRetentionMode === "OFFICIAL_2025"}
                        className={`hp-option is-official ${effectiveRetentionMode === "OFFICIAL_2025" ? "is-selected" : ""}`}
                        onClick={() => setEffectiveRetentionMode("OFFICIAL_2025")}
                      >
                        <span className="hp-option-top">
                          <span className="hp-option-index">01 / Verified rosters</span>
                          <span className="hp-option-state">{effectiveRetentionMode === "OFFICIAL_2025" ? "Selected" : "Choose official"}</span>
                        </span>
                        <span className="hp-option-icon" aria-hidden="true"><RuleIcon name="rtm" size={22} /></span>
                        <strong className="hp-option-title">Official Retention</strong>
                        <small className="hp-option-blurb">Use the supplied IPL 2025 retentions and existing 2025 rules.</small>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={effectiveRetentionMode === "CUSTOM_2024"}
                        className={`hp-option is-custom ${effectiveRetentionMode === "CUSTOM_2024" ? "is-selected" : ""}`}
                        onClick={() => setEffectiveRetentionMode("CUSTOM_2024")}
                      >
                        <span className="hp-option-top">
                          <span className="hp-option-index">02 / Build your own squad</span>
                          <span className="hp-option-state">{effectiveRetentionMode === "CUSTOM_2024" ? "Selected" : "Choose custom"}</span>
                        </span>
                        <span className="hp-option-icon" aria-hidden="true"><RuleIcon name="format" size={22} /></span>
                        <strong className="hp-option-title">Custom Retention</strong>
                        <small className="hp-option-blurb">Choose from the existing 2024 franchise squads.</small>
                      </button>
                    </div>
                  ) : (
                    <p className="hp-retention-summary">
                      The room loads the dedicated 2026 player catalog and franchise-wise retained list automatically. No player upload is needed. Each franchise starts with ₹125 Cr; its listed retained salaries are deducted from that purse.
                    </p>
                  )}
                  {renderRuleLine(selectedAuction.rules)}
                </div>
              )}

              {step === 3 && (
                <div className="hp-franchise">
                  <div className="hp-franchise-side">
                    <div className="hp-field">
                      <label htmlFor="manager-name-input">Manager name</label>
                      <input
                        id="manager-name-input"
                        ref={nameInputRef}
                        type="text"
                        className={`hp-input ${nameError ? "is-invalid" : ""}`}
                        placeholder="Enter your name"
                        value={managerName}
                        maxLength={18}
                        autoComplete="nickname"
                        aria-invalid={nameError}
                        aria-describedby={nameError ? "hp-name-error" : undefined}
                        onChange={(e) => {
                          setManagerName(e.target.value);
                          setNameError(false);
                          try {
                            localStorage.setItem("ipl_manager_name", e.target.value);
                          } catch {}
                        }}
                      />
                      {nameError && <span id="hp-name-error" className="hp-error">Enter a manager name to continue.</span>}
                    </div>

                    <div className="hp-identity" key={selectedTeamMeta.code} style={teamVars(selectedTeamMeta)}>
                      <TeamMark team={selectedTeamMeta} size={58} broken={brokenLogos[selectedTeamMeta.code]} onError={markBroken} />
                      <span className="hp-identity-copy">
                        <small className="hp-eyebrow">Your franchise</small>
                        <strong>{selectedTeamMeta.full}</strong>
                        {selectedTeamMeta.chant && (
                          <span className="hp-chant">{selectedTeamMeta.chant}</span>
                        )}
                      </span>
                      <span className="hp-identity-code" aria-hidden="true">{selectedTeamMeta.code}</span>
                    </div>
                  </div>

                  <div className="hp-team-picker">
                    <div className="hp-team-picker-head">
                      <span className="hp-eyebrow">Choose your side</span>
                      <span className="hp-team-picker-selected">{selectedTeamMeta.full}</span>
                    </div>
                    <div className="hp-team-grid" role="radiogroup" aria-label="Select your IPL franchise">
                      {IPL_FRANCHISES.map((team) => (
                        <button
                          key={team.code}
                          type="button"
                          role="radio"
                          aria-checked={userTeam === team.code}
                          aria-label={team.full}
                          className={`hp-team-option ${userTeam === team.code ? "is-selected" : ""}`}
                          style={teamVars(team)}
                          onClick={() => setUserTeam(team.code)}
                        >
                          <TeamMark team={team} size={38} broken={brokenLogos[team.code]} onError={markBroken} />
                          <span className="hp-team-option-copy">
                            <strong>{team.code}</strong>
                            <small>{team.name}</small>
                          </span>
                          {userTeam === team.code && <span className="hp-team-check" aria-hidden="true">✓</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="hp-final">
                  <div className="hp-summary" style={teamVars(selectedTeamMeta)}>
                    <div className="hp-summary-head">
                      <TeamMark team={selectedTeamMeta} size={48} broken={brokenLogos[selectedTeamMeta.code]} onError={markBroken} />
                      <span className="hp-summary-copy">
                        <small className="hp-eyebrow">Franchise</small>
                        <strong>{selectedTeamMeta.full}</strong>
                        <span className="hp-chant">
                          {selectedTeamMeta.code}{selectedTeamMeta.chant ? ` · ${selectedTeamMeta.chant}` : ""}
                        </span>
                      </span>
                      <button type="button" className="hp-link-btn" onClick={() => setStep(3)}>Edit</button>
                    </div>

                    <dl className="hp-summary-rows">
                      <div className="hp-summary-row">
                        <span className="hp-summary-icon"><RuleIcon name="format" size={16} /></span>
                        <span className="hp-summary-text"><dt>Auction format</dt><dd>{selectedAuction.title}</dd></span>
                        <button type="button" className="hp-link-btn" onClick={() => setStep(1)}>Edit</button>
                      </div>
                      <div className="hp-summary-row">
                        <span className="hp-summary-icon"><RuleIcon name="rtm" size={16} /></span>
                        <span className="hp-summary-text"><dt>Retention</dt><dd>{retentionLabel}</dd></span>
                        <button type="button" className="hp-link-btn" onClick={() => setStep(2)}>Edit</button>
                      </div>
                      <div className="hp-summary-row">
                        <span className="hp-summary-icon"><RuleIcon name="manager" size={16} /></span>
                        <span className="hp-summary-text"><dt>Manager</dt><dd>{displayName}</dd></span>
                        <button type="button" className="hp-link-btn" onClick={() => setStep(3)}>Edit</button>
                      </div>
                    </dl>

                    <p className="hp-summary-rules" aria-label="Key auction rules">
                      {quickRules.map((r) => (
                        <span key={r.key}><b>{r.value}</b> {r.label}</span>
                      ))}
                    </p>
                  </div>

                  <div className="hp-final-col hp-create">
                    <span className="hp-eyebrow">Host a new room</span>
                    <div className="hp-room-config">
                      <label className="hp-room-cash">
                        <input
                          type="checkbox"
                          checked={allowCashTrades}
                          onChange={(event) => setAllowCashTrades(event.target.checked)}
                        />
                        Allow cash in trades
                      </label>
                    </div>
                    <PrimaryButton onClick={handleCreateRoom} disabled={isStarting}>
                      {isStarting ? "Creating room..." : "Create Auction Room"}
                    </PrimaryButton>
                  </div>

                  <div className={`hp-final-col hp-join ${hasInviteCodeInUrl ? "is-invited" : ""}`}>
                    <span className="hp-eyebrow">Or join an existing room</span>
                    <div className="hp-field">
                      <label htmlFor="room-code-input">Room code</label>
                      <input
                        id="room-code-input"
                        ref={joinInputRef}
                        type="text"
                        className="hp-input hp-input-code"
                        placeholder="6 characters"
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                        maxLength={6}
                        autoCapitalize="characters"
                        autoComplete="off"
                        aria-describedby="hp-code-hint"
                      />
                    </div>
                    <span id="hp-code-hint" className={`hp-code-hint ${codeLen === 6 ? "is-ready" : ""}`}>
                      {codeLen === 6
                        ? "Code looks good"
                        : codeLen > 0
                          ? `${6 - codeLen} more character${6 - codeLen === 1 ? "" : "s"} needed`
                          : "Ask the host for the 6-character code"}
                    </span>
                    <SecondaryButton onClick={handleJoinRoom} disabled={isJoining}>
                      {isJoining ? "Joining..." : "Join Room"}
                    </SecondaryButton>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="hp-features" aria-label="Platform capabilities">
          {FEATURE_HIGHLIGHTS.map((item) => {
            const IconComp = item.icon;
            return (
              <GlassCard key={item.title} interactive className="hp-feature-card">
                <span className="hp-feature-icon" aria-hidden="true">
                  <IconComp size={18} />
                </span>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </GlassCard>
            );
          })}
        </section>

        <section className="hp-live" aria-labelledby="hp-live-title">
          <h2 id="hp-live-title" className="hp-live-title">
            <span className={`hp-live-dot ${hasRooms ? "is-on" : ""}`} aria-hidden="true" />
            Live public rooms
            {hasRooms && <StatusBadge variant="live">{publicRooms.length} live</StatusBadge>}
          </h2>

          {hasRooms ? (
            <ul className="hp-live-rail">
              {publicRooms.map((room) => (
                <li key={room.roomId} className="hp-room-card">
                  <span className="hp-room-id">{room.roomId}</span>
                  <span className="hp-room-meta">
                    <span className="hp-room-status">{room.status}</span>
                    <span className="hp-room-count">{room.participants} joined</span>
                  </span>
                  <SecondaryButton size="sm" onClick={() => useRoomFromList(room.roomId)}>
                    Join
                  </SecondaryButton>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hp-live-empty">
              <RuleIcon name="live" size={16} />
              <strong>No public rooms are live right now.</strong>
              <span>Create a room and share the code, and it will appear here for others to join.</span>
            </p>
          )}
        </section>
      </div>

      <DarkModal
        open={showDevModal}
        onClose={() => setShowDevModal(false)}
        title="CHINMAY N"
        subtitle="LEAD ARCHITECT & DEVELOPER"
        ariaLabelledBy="hp-about-title"
      >
        <p className="modal-quote">&ldquo;Building immersive digital realities, one bid at a time.&rdquo;</p>
      </DarkModal>
    </PageBackground>
  );
}

export default HomePage;
