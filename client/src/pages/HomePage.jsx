import { useState, useRef, useEffect } from "react";
import api from "../services/api";
import socket from "../services/socket";
import { applyRoomSession, saveRoomSession } from '../services/roomSession';
import "./HomePage.css";

// chant: only verified franchise chants are listed (user-supplied, plus KKR's official
// motto and GT's team anthem). Franchises without a verified chant simply omit the line.
const IPL_FRANCHISES = [
  { code: "CSK", name: "Chennai", full: "Chennai Super Kings", chant: "WHISTLE PODU", color: "#F5A623", logo: "/logos/csk.png" },
  { code: "MI", name: "Mumbai", full: "Mumbai Indians", chant: "AALA RE", color: "#1E6FD9", logo: "/logos/mi.png" },
  { code: "RCB", name: "Bangalore", full: "RC Bengaluru", chant: "PLAY BOLD", color: "#E11D48", logo: "/logos/rcb.png" },
  { code: "KKR", name: "Kolkata", full: "Kolkata Knight Riders", chant: "KORBO LORBO JEETBO", color: "#7B3FC4", logo: "/logos/kkr.png" },
  { code: "SRH", name: "Hyderabad", full: "Sunrisers Hyderabad", chant: "ORANGE ARMY", color: "#EA580C", logo: "/logos/srh.png" },
  { code: "RR", name: "Rajasthan", full: "Rajasthan Royals", chant: "HALLA BOL", color: "#F472B6", logo: "/logos/rr.png" },
  { code: "DC", name: "Delhi", full: "Delhi Capitals", chant: "ROAR MACHA", color: "#2563EB", logo: "/logos/dc.png" },
  { code: "GT", name: "Gujarat", full: "Gujarat Titans", chant: "AAVA DE", color: "#3B6FD4", logo: "/logos/gt.png" },
  { code: "LSG", name: "Lucknow", full: "Lucknow Super Giants", chant: "AB APNI BAARI HAI", color: "#38BDF8", logo: "/logos/lsg.png" },
  { code: "PBKS", name: "Punjab", full: "Punjab Kings", chant: "SADDA PUNJAB",  color: "#EF4444", logo: "/logos/pbks.png" }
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

const AUCTIONS = [
  {
    id: "mega",
    title: "IPL 2025 Mega Auction",
    blurb: "Existing IPL 2025 Mega Auction rules and player pool",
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
    blurb: "Official 2026 auction catalog and supplied franchise retentions",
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

function RuleIcon({ name, size = 20 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_PATHS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

// Per-franchise accent variables (all franchise colours are 6-digit hex).
const teamVars = (team) => ({
  "--team": team.color,
  "--team-soft": `${team.color}26`,
  "--team-line": `${team.color}73`
});

/* ------------------------------------------------------------------ */
/* Animated cricket background: line-art SVG symbols, CSS-only drift,  */
/* sway and breathing, light pointer parallax. Pure decoration.        */
/* ------------------------------------------------------------------ */
const BG_ICONS = [
  // s = symbol, x/y = % of viewport, z = px size, r = rotation, l = parallax layer, c = colour, m = show on mobile
  { s: "bat", x: 3, y: 9, z: 112, r: -28, l: 2, c: "gold", m: 1 },
  { s: "ball", x: 17, y: 5, z: 62, r: 0, l: 3, c: "orange" },
  { s: "stumps", x: 30, y: 13, z: 92, r: 8, l: 1, c: "gold", m: 1 },
  { s: "batter", x: 45, y: 3, z: 124, r: 0, l: 2, c: "slate", m: 1 },
  { s: "helmet", x: 62, y: 9, z: 92, r: -10, l: 3, c: "gold" },
  { s: "trophy", x: 77, y: 4, z: 100, r: 10, l: 1, c: "gold", m: 1 },
  { s: "bowler", x: 90, y: 13, z: 124, r: 0, l: 2, c: "slate" },
  { s: "gavel", x: 7, y: 34, z: 92, r: -15, l: 3, c: "orange", m: 1 },
  { s: "ball", x: 23, y: 41, z: 52, r: 0, l: 1, c: "gold" },
  { s: "gloves", x: 37, y: 56, z: 86, r: 18, l: 2, c: "orange" },
  { s: "pads", x: 55, y: 32, z: 102, r: -14, l: 1, c: "slate" },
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

function CricketBackground({ bgRef }) {
  return (
    <div className="hp-bg" ref={bgRef} aria-hidden="true">
      <svg width="0" height="0" style={{ position: "absolute" }} focusable="false">
        <defs>
          <symbol id="hp-ic-bat" viewBox="0 0 100 100">
            <path d="M43 40h14l3 46c0 6-5 9-10 9s-10-3-10-9z" />
            <path d="M50 46v42M47 40V12M53 40V12M46 12h8" />
          </symbol>
          <symbol id="hp-ic-ball" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="32" />
            <path d="M24 34c16 10 16 22 0 32M76 34c-16 10-16 22 0 32" />
            <path d="M30 40l5 2M32 50h6M30 60l5-2M70 40l-5 2M68 50h-6M70 60l-5-2" />
          </symbol>
          <symbol id="hp-ic-gloves" viewBox="0 0 100 100">
            <path d="M22 56V32c0-5 7-5 7 0v15-25c0-5 8-5 8 0v23-28c0-5 8-5 8 0v28-24c0-5 8-5 8 0v27l7-13c3-5 10-1 7 4L57 68l-6 17c-2 6-7 9-14 7-11-3-18-15-15-26z" />
            <path d="M63 47 75 36c4-4 10 2 6 6L68 57M30 74c5 4 10 6 16 6" />
          </symbol>
          <symbol id="hp-ic-pads" viewBox="0 0 100 100">
            <path d="M28 15h44l8 16-5 56H55l-5-33-5 33H25l-5-56z" />
            <path d="M28 15 39 7h22l11 8M26 41h48M23 67h27M54 67h24M28 31h44" />
          </symbol>
          <symbol id="hp-ic-stumps" viewBox="0 0 100 100">
            <path d="M32 26v62M50 26v62M68 26v62" />
            <path d="M30 22h19M51 22h19M20 90h60" />
          </symbol>
          <symbol id="hp-ic-helmet" viewBox="0 0 100 100">
            <path d="M18 62C18 36 36 22 56 24c18 2 28 18 26 38z" />
            <path d="M18 62h16M56 62v20M66 62v20M76 62v16M52 70h28M52 80h26M42 62v14" />
          </symbol>
          <symbol id="hp-ic-trophy" viewBox="0 0 100 100">
            <path d="M34 16h32v22c0 12-8 20-16 20s-16-8-16-20z" />
            <path d="M34 22H22c0 12 6 18 14 20M66 22h12c0 12-6 18-14 20" />
            <path d="M50 58v14M38 72h24v12H38zM32 88h36" />
          </symbol>
          <symbol id="hp-ic-gavel" viewBox="0 0 100 100">
            <path d="M28 30L50 14l16 24-22 16z" />
            <path d="M52 46l30 38M58 90h34" />
          </symbol>
          <symbol id="hp-ic-batter" viewBox="0 0 100 100">
            <circle cx="46" cy="16" r="7" fill="currentColor" stroke="none" />
            <path d="M40 26h16l6 28H36z" fill="currentColor" stroke="none" />
            <path d="M42 52l-8 38M54 52l4 38" strokeWidth="7" />
            <path d="M54 32l22 16M76 48l8 34" strokeWidth="5" />
          </symbol>
          <symbol id="hp-ic-bowler" viewBox="0 0 100 100">
            <circle cx="44" cy="18" r="7" fill="currentColor" stroke="none" />
            <path d="M36 27l18 3-4 28H38z" fill="currentColor" stroke="none" />
            <path d="M52 30L66 6M38 30L22 46" strokeWidth="6" />
            <path d="M50 58l20 18 2 16M42 58L30 76 16 86" strokeWidth="7" />
          </symbol>
        </defs>
      </svg>

      {[1, 2, 3].map((layer) => (
        <div key={layer} className={`hp-layer hp-layer-${layer}`}>
          {BG_ICONS.map((ic, i) =>
            ic.l === layer ? (
              <span
                key={i}
                className={`hp-ic hp-ic-${ic.c} ${ic.m ? "" : "hp-ic-desktop"}`}
                style={{
                  left: `${ic.x}%`,
                  top: `${ic.y}%`,
                  width: ic.z,
                  height: ic.z,
                  "--rot": `${ic.r}deg`,
                  "--dur": `${34 + ((i * 7) % 22)}s`,
                  "--sway": `${20 + ((i * 3) % 14)}s`,
                  "--delay": `${-((i * 5) % 30)}s`,
                  "--dir": i % 2 ? 1 : -1
                }}
              >
                <svg viewBox="0 0 100 100" width="100%" height="100%">
                  <use href={`#hp-ic-${ic.s}`} />
                </svg>
              </span>
            ) : null
          )}
        </div>
      ))}
      <div className="hp-bg-vignette" />
    </div>
  );
}

function TeamMark({ team, size = 36, broken, onError }) {
  return (
    <span className="hp-team-mark" style={{ background: team.color, width: size, height: size }}>
      {!broken ? (
        <img
          src={team.logo}
          alt=""
          onError={(e) => {
            if (team && REMOTE_LOGOS[team.code] && e.target.src !== REMOTE_LOGOS[team.code]) {
              e.target.src = REMOTE_LOGOS[team.code];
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

function FranchiseSelect({ value, onChange, brokenLogos, onLogoError }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const selectedIndex = Math.max(0, IPL_FRANCHISES.findIndex((t) => t.code === value));
  const selected = IPL_FRANCHISES[selectedIndex];

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const openList = () => {
    setActive(selectedIndex);
    setOpen(true);
  };

  const choose = (team) => {
    onChange(team.code);
    setOpen(false);
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape") return setOpen(false);
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      if (!open) return openList();
      if (e.key === "ArrowDown") setActive((i) => Math.min(i + 1, IPL_FRANCHISES.length - 1));
      else if (e.key === "ArrowUp") setActive((i) => Math.max(i - 1, 0));
      else choose(IPL_FRANCHISES[active]);
    }
  };

  return (
    <div className="hp-select" ref={rootRef}>
      <button
        type="button"
        className={`hp-select-trigger ${open ? "is-open" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls="hp-franchise-list"
        aria-labelledby="hp-franchise-label"
        aria-activedescendant={open ? `hp-opt-${IPL_FRANCHISES[active].code}` : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
      >
        <TeamMark team={selected} size={38} broken={brokenLogos[selected.code]} onError={onLogoError} />
        <span className="hp-select-copy">
          <strong>{selected.full}</strong>
          <small className="hp-chant">{selected.code}{selected.chant ? <> <i aria-hidden="true">·</i> <span>{selected.chant}</span></> : null}</small>
        </span>
        <svg className="hp-chevron" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      <ul
        className={`hp-select-list ${open ? "is-open" : ""}`}
        id="hp-franchise-list"
        role="listbox"
        aria-label="IPL franchises"
        aria-hidden={!open}
      >
        {IPL_FRANCHISES.map((team, i) => (
          <li
            key={team.code}
            id={`hp-opt-${team.code}`}
            role="option"
            aria-selected={team.code === value}
            className={`hp-select-option ${team.code === value ? "is-selected" : ""} ${i === active ? "is-active" : ""}`}
            onPointerEnter={() => setActive(i)}
            onClick={() => choose(team)}
          >
            <TeamMark team={team} size={34} broken={brokenLogos[team.code]} onError={onLogoError} />
            <span className="hp-select-copy">
              <strong>{team.full}</strong>
              <small className="hp-chant">{team.chant ? <span>{team.chant}</span> : team.code}</small>
            </span>
            <svg className="hp-opt-check" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
          </li>
        ))}
      </ul>
    </div>
  );
}

// `publicRooms` is optional and must come from real backend data:
// [{ roomId, status, participants }]. Nothing is invented here.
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
    try {
      return localStorage.getItem("ipl_manager_name") || "";
    } catch {
      return "";
    }
  });
  const [roomName, setRoomName] = useState("");
  const [timerLimit, setTimerLimit] = useState(6);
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
  const bgRef = useRef(null);
  const nameInputRef = useRef(null);
  const joinInputRef = useRef(null);

  const hasInviteCodeInUrl = Boolean(
    (() => {
      try {
        return new URLSearchParams(window.location.search).get("room");
      } catch {
        return false;
      }
    })()
  );

  // 1 Retention mode -> 2 Format and rules -> 3 Franchise -> 4 Create / Join.
  // An invitation skips setup and opens the manager/franchise step directly.
  const [step, setStep] = useState(hasInviteCodeInUrl ? 3 : 1);
  // Furthest step reached, so steps stay clickable after going back to edit.
  const [maxStep, setMaxStep] = useState(hasInviteCodeInUrl ? 3 : 1);

  useEffect(() => {
    setMaxStep((m) => Math.max(m, step));
  }, [step]);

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

  // Stepper navigation: every step already reached stays reachable; entered data is kept in state.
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

  return (
    <div className="pro-home-screen" id="top">
      <CricketBackground bgRef={bgRef} />

      <div className="hp-shell">
        <nav className="hp-nav" aria-label="Main navigation">
          <div className="hp-nav-links">
            <a className="hp-nav-link" href="#top" aria-current="page">Home</a>
          </div>
        </nav>

        <header className="hp-hero">
          <p className="hp-hero-kicker"><span /> THE GAME BEGINS HERE</p>
          <h1 className="hp-title-main">
            <span className="hp-ipl">IPL</span> <span className="hp-title-secondary">AUCTION SIMULATOR</span>
          </h1>
          <p className="hp-tagline">BUILD YOUR TEAM. MASTER THE AUCTION. WIN THE CHAMPIONSHIP.</p>
        </header>

        <ol className="hp-stepper" aria-label="Progress">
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
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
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
          <div className="pro-invite-banner">
            Invite for room <strong>{joinCodeInput}</strong> detected. Enter your name and pick a franchise to join.
          </div>
        )}

        <section className="hp-stage" aria-live="polite">
          <div className="hp-stage-body" key={step}>
            <div className="hp-stage-head">
              <h2 className="hp-stage-title">
                {step === 1 && "Choose your auction edition"}
                {step === 2 && (auctionType === "mini" ? "IPL 2026 retained rosters" : "Choose your retention mode")}
                {step === 3 && "Select your franchise"}
                {step === 4 && "Review and create your room"}
              </h2>
              <p className="hp-stage-sub">{STEP_SUBTITLES[step]}</p>
            </div>

            {/* STEP 1: AUCTION EDITION */}
            {step === 1 && (
              <>
                <div className="hp-auction-cards" role="radiogroup" aria-label="Auction edition">
                  {AUCTIONS.map((auction) => {
                    const chosen = auctionType === auction.id;
                    return <button key={auction.id} type="button" role="radio" aria-checked={chosen}
                      className={`hp-auction-card ${chosen ? "is-selected" : ""}`}
                      onClick={() => setAuctionType(auction.id)}>
                      <span className="hp-auction-badge" aria-hidden="true"><RuleIcon name="format" size={24} /></span>
                      <span className="hp-auction-card-text"><strong>{auction.title}</strong><small>{auction.blurb}</small></span>
                      <span className="hp-auction-action">{chosen ? "SELECTED" : "Select"}</span>
                    </button>;
                  })}
                </div>
                <button type="button" className="hp-btn hp-btn-primary hp-btn-narrow hp-retention-continue" onClick={() => setStep(2)}>
                  Continue
                </button>
              </>
            )}

            {/* STEP 2: EDITION RETENTION SETUP */}
            {step === 2 && (
              <>
                {auctionType === "mega" ? <>
                  <div className="hp-retention-grid" role="radiogroup" aria-label="Retention mode">
                    <button type="button" role="radio" aria-checked={effectiveRetentionMode === "OFFICIAL_2025"}
                      className={`hp-retention-choice is-official ${effectiveRetentionMode === "OFFICIAL_2025" ? "is-selected" : ""}`}
                      onClick={() => setEffectiveRetentionMode("OFFICIAL_2025")}>
                      <span className="hp-retention-art" aria-hidden="true"><RuleIcon name="rtm" size={34} /></span>
                      <span className="hp-retention-copy"><small>01 / VERIFIED ROSTERS</small><strong>OFFICIAL RETENTION</strong><span>Use the supplied IPL 2025 retentions and existing 2025 rules.</span></span>
                      <span className="hp-retention-choose">{effectiveRetentionMode === "OFFICIAL_2025" ? "SELECTED" : "CHOOSE OFFICIAL"}</span>
                    </button>
                    <button type="button" role="radio" aria-checked={effectiveRetentionMode === "CUSTOM_2024"}
                      className={`hp-retention-choice is-custom ${effectiveRetentionMode === "CUSTOM_2024" ? "is-selected" : ""}`}
                      onClick={() => setEffectiveRetentionMode("CUSTOM_2024")}>
                      <span className="hp-retention-art" aria-hidden="true"><RuleIcon name="format" size={34} /></span>
                      <span className="hp-retention-copy"><small>02 / BUILD YOUR OWN SQUAD</small><strong>CUSTOM RETENTION</strong><span>Choose from the existing 2024 franchise squads.</span></span>
                      <span className="hp-retention-choose">{effectiveRetentionMode === "CUSTOM_2024" ? "SELECTED" : "CHOOSE CUSTOM"}</span>
                    </button>
                  </div>
                  <div className="hp-rules-grid">{selectedAuction.rules.map((r) => <div className="hp-rule" key={r.key}><span className="hp-rule-icon"><RuleIcon name={r.key} /></span><strong>{r.value}</strong><small>{r.label}</small></div>)}</div>
                </> : <>
                  <div className="hp-rules-grid">{selectedAuction.rules.map((r) => <div className="hp-rule" key={r.key}><span className="hp-rule-icon"><RuleIcon name={r.key} /></span><strong>{r.value}</strong><small>{r.label}</small></div>)}</div>
                  <div className="hp-retention-summary">The room loads the dedicated 2026 player catalog and franchise-wise retained list automatically. No player upload is needed. Each franchise starts with ₹125 Cr; its listed retained salaries are deducted from that purse.</div>
                </>}
                <button type="button" className="hp-btn hp-btn-primary hp-btn-narrow" style={{ marginTop: 20 }} onClick={() => setStep(3)}>
                  Continue to Franchise
                </button>
              </>
            )}

            {/* STEP 3: MANAGER + FRANCHISE */}
            {step === 3 && (
              <>
                <div className="hp-form-row">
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
                        onClick={() => setUserTeam(team.code)}
                      >
                        <TeamMark team={team} size={36} broken={brokenLogos[team.code]} onError={markBroken} />
                        <span className="hp-team-option-copy">
                          <strong>{team.code}</strong>
                          <small>{team.name}</small>
                        </span>
                        {userTeam === team.code && <span className="hp-team-check" aria-hidden="true">✓</span>}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="hp-identity" key={selectedTeamMeta.code} style={teamVars(selectedTeamMeta)}>
                  <TeamMark team={selectedTeamMeta} size={64} broken={brokenLogos[selectedTeamMeta.code]} onError={markBroken} />
                  <span className="hp-identity-copy">
                    <small className="hp-eyebrow">Your franchise</small>
                    <strong>{selectedTeamMeta.full}</strong>
                    {selectedTeamMeta.chant && (
                      <span className="hp-identity-meta hp-chant">
                        <i className="hp-swatch" aria-hidden="true" />
                        <span>{selectedTeamMeta.chant}</span>
                      </span>
                    )}
                  </span>
                  <span className="hp-identity-code">{selectedTeamMeta.code}</span>
                </div>

                <button type="button" className="hp-btn hp-btn-primary hp-btn-narrow" onClick={continueFromFranchise}>
                  Continue
                </button>
              </>
            )}

            {/* STEP 4: CREATE + JOIN */}
            {step === 4 && (
              <div className="hp-final">
                <div className="hp-summary" style={teamVars(selectedTeamMeta)}>
                  <div className="hp-summary-head">
                    <TeamMark team={selectedTeamMeta} size={56} broken={brokenLogos[selectedTeamMeta.code]} onError={markBroken} />
                    <span className="hp-summary-copy">
                      <small className="hp-eyebrow">Franchise</small>
                      <strong>{selectedTeamMeta.full}</strong>
                      <span className="hp-summary-colors hp-chant">
                        <i className="hp-swatch" aria-hidden="true" />
                        <span>{selectedTeamMeta.code}{selectedTeamMeta.chant ? ` · ${selectedTeamMeta.chant}` : ""}</span>
                      </span>
                    </span>
                    <button type="button" className="hp-link-btn" onClick={() => setStep(3)}>Edit</button>
                  </div>

                  <dl className="hp-summary-rows">
                    <div className="hp-summary-row">
                      <span className="hp-summary-icon"><RuleIcon name="format" size={16} /></span>
                      <dt>Auction format</dt>
                      <dd>{selectedAuction.title}</dd>
                      <button type="button" className="hp-link-btn" onClick={() => setStep(1)}>Edit</button>
                    </div>
                    <div className="hp-summary-row">
                      <span className="hp-summary-icon"><RuleIcon name="rtm" size={16} /></span>
                      <dt>Retention</dt>
                      <dd>{auctionType === "mini" ? "Supplied IPL 2026 retained players" : effectiveRetentionMode === "CUSTOM_2024" ? "Custom IPL 2024 Strategy" : "Official IPL 2025 Retentions"}</dd>
                      <button type="button" className="hp-link-btn" onClick={() => setStep(2)}>Edit</button>
                    </div>
                    <div className="hp-summary-row">
                      <span className="hp-summary-icon"><RuleIcon name="manager" size={16} /></span>
                      <dt>Manager</dt>
                      <dd>{displayName}</dd>
                      <button type="button" className="hp-link-btn" onClick={() => setStep(3)}>Edit</button>
                    </div>
                  </dl>

                  <ul className="hp-summary-chips" aria-label="Key auction rules">
                    {quickRules.map((r) => (
                      <li className="hp-chip" key={r.key}>
                        <b>{r.value}</b> {r.label}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="hp-final-actions">
                  <div className="hp-room-config">
                    <label className="hp-field">
                      <span>Room name</span>
                      <input className="hp-input" maxLength={48} value={roomName} onChange={event => setRoomName(event.target.value)} placeholder={`${selectedAuction.title} · ${displayName}`} />
                    </label>
                    <label className="hp-field">
                      <span>Bid clock</span>
                      <select className="hp-input" value={timerLimit} onChange={event => setTimerLimit(Number(event.target.value))}>
                        <option value={5}>5 seconds</option><option value={6}>6 seconds</option><option value={10}>10 seconds</option>
                      </select>
                    </label>
                    <label className="hp-room-cash"><input type="checkbox" checked={allowCashTrades} onChange={event => setAllowCashTrades(event.target.checked)} /> Allow cash in trades</label>
                  </div>
                  <button type="button" className="hp-btn hp-btn-create" onClick={handleCreateRoom} disabled={isStarting}>
                    {isStarting ? "Creating room..." : "Create Auction Room"}
                  </button>

                  <div className="hp-or"><span>or join an existing room</span></div>

                  <div className={`hp-join ${hasInviteCodeInUrl ? "is-invited" : ""}`}>
                    <div className="hp-field hp-join-field">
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
                    <button type="button" className="hp-btn hp-btn-join" onClick={handleJoinRoom} disabled={isJoining}>
                      {isJoining ? "Joining..." : "Join Room"}
                    </button>
                    <span id="hp-code-hint" className={`hp-code-hint ${codeLen === 6 ? "is-ready" : ""}`}>
                      {codeLen === 6 ? "Code looks good" : codeLen > 0 ? `${6 - codeLen} more character${6 - codeLen === 1 ? "" : "s"} needed` : "Ask the host for the 6-character code"}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="hp-live" aria-labelledby="hp-live-title">
          <div className="hp-live-head">
            <h2 id="hp-live-title" className="hp-live-title">
              <span className={`hp-live-dot ${hasRooms ? "is-on" : ""}`} aria-hidden="true" />
              Live public rooms
            </h2>
            {hasRooms && <span className="hp-live-badge">{publicRooms.length} live</span>}
          </div>

          {hasRooms ? (
            <ul className="hp-live-rail">
              {publicRooms.map((room) => (
                <li key={room.roomId} className="hp-room-card">
                  <span className="hp-room-id">{room.roomId}</span>
                  <span className="hp-room-meta">
                    <span className="hp-room-status">{room.status}</span>
                    <span className="hp-room-count">{room.participants} joined</span>
                  </span>
                  <button type="button" className="hp-btn hp-btn-small" onClick={() => useRoomFromList(room.roomId)}>
                    Join
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="hp-live-empty">
              <span className="hp-live-empty-icon" aria-hidden="true"><RuleIcon name="live" size={20} /></span>
              <p className="hp-empty">
                <strong>No public rooms are live right now</strong>
                <span>Create a room and share the code, and it will appear here for others to join.</span>
              </p>
            </div>
          )}
        </section>

        <footer className="hp-footer">
          <button type="button" className="hp-footer-about" onClick={() => setShowDevModal(true)}>
            About
          </button>
        </footer>
      </div>

      {showDevModal && (
        <div className="aww-modal-overlay" onClick={() => setShowDevModal(false)}>
          <div className="aww-modal" onClick={(e) => e.stopPropagation()}>
            <button className="aww-modal-close" onClick={() => setShowDevModal(false)}>✕</button>
            <h2 className="modal-title">CHINMAY N</h2>
            <h4 className="modal-subtitle">LEAD ARCHITECT &amp; DEVELOPER</h4>
            <p className="modal-quote">"Building immersive digital realities, one bid at a time."</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default HomePage;
