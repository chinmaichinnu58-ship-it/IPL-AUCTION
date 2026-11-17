import { useState, useRef, useEffect } from "react";
import api from "../services/api";
import socket from "../services/socket";
import { applyRoomSession, saveRoomSession } from '../services/roomSession';
import "./HomePage.css";

// chant: only verified franchise chants are listed (user-supplied, plus KKR's official
// motto and GT's team anthem). Franchises without a verified chant simply omit the line.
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
  { code: "PBKS", name: "Punjab", full: "Punjab Kings", chant: "SADDA PUNJAB",  color: "#EF4444", logo: "/logos/pbks.png" }
];

const REMOTE_LOGOS = {
  CSK: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313421.logo.png',
  DC: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313422.logo.png',
  GT: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/334700/334707.png',
  KKR: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313419.logo.png',
  LSG: 'https://images.seeklogo.com/logo-png/46/1/lucknow-super-giants-logo-png_seeklogo-465449.png',
  MI: 'https://upload.wikimedia.org/wikipedia/en/thumb/c/cd/Mumbai_Indians_Logo.svg/500px-Mumbai_Indians_Logo.svg.png', // official MI emblem
  PBKS: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/317000/317003.png',
  // Current Royal Challengers Bengaluru crest (the old 'Bangalore' crest is no longer used).
  RCB: 'https://upload.wikimedia.org/wikipedia/en/thumb/d/d4/Royal_Challengers_Bengaluru_Logo.svg/500px-Royal_Challengers_Bengaluru_Logo.svg.png',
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
/* Background: near-black charcoal with faint cricket-equipment line   */
/* art (bats, stumps, gloves, helmets, pads, bails) tiled across the   */
/* page, soft lime ambient light and occasional gold highlights.       */
/* Pure decoration, hidden from assistive technology.                  */
/* ------------------------------------------------------------------ */
function StadiumBackground({ bgRef }) {
  return (
    <div className="hp-bg" ref={bgRef} aria-hidden="true">
      <div className="hp-bg-sky" />
      <svg className="hp-ground" width="100%" height="100%" focusable="false">
        <defs>
          <pattern id="hp-p-gear" width="560" height="520" patternUnits="userSpaceOnUse" patternTransform="rotate(-8)">
            {/* bat */}
            <g className="hp-gear" transform="translate(60 40) rotate(28)">
              <rect x="-6" y="0" width="12" height="70" rx="5" />
              <path d="M-4 12h8M-4 24h8M-4 36h8M-4 48h8" />
              <path d="M-6 70 L-20 82 L-20 250 Q0 266 20 250 L20 82 L6 70 Z" />
              <path d="M0 96 V236" />
            </g>
            {/* stumps and bails */}
            <g className="hp-gear" transform="translate(300 60)">
              <path d="M0 14 V150M26 14 V150M52 14 V150" />
              <path d="M-4 10 h28M26 10 h30" />
              <path d="M-10 156 h72" />
            </g>
            {/* helmet */}
            <g className="hp-gear hp-gear-gold" transform="translate(440 250)">
              <path d="M-50 20 Q-50 -42 0 -46 Q52 -44 54 14 L54 26 L-56 26 Z" />
              <path d="M-56 26 L-62 34 L58 34" />
              <path d="M-30 34 V64 Q0 76 34 64 V34M-30 48 H34M-2 34 V72" />
              <path d="M-36 -10 Q0 -30 38 -8" />
            </g>
            {/* glove */}
            <g className="hp-gear" transform="translate(130 340)">
              <path d="M-30 60 V0 Q-30 -10 -22 -10 Q-14 -10 -14 0 V-20 Q-14 -30 -6 -30 Q2 -30 2 -20 V-24 Q2 -34 10 -34 Q18 -34 18 -24 V-14 Q18 -24 26 -24 Q34 -24 34 -14 V40 Q34 60 14 64 L-30 60 Z" />
              <path d="M-30 30 L-46 14 Q-54 6 -46 0 Q-40 -4 -32 4" />
              <path d="M-34 60 h72 v26 h-72 Z" />
              <path d="M-14 4 V40M2 0 V40M18 0 V40" />
            </g>
            {/* pad */}
            <g className="hp-gear" transform="translate(380 390) rotate(-12)">
              <rect x="-26" y="-60" width="52" height="150" rx="20" />
              <path d="M-9 -54 V84M9 -54 V84" />
              <path d="M-34 -30 h68M-34 20 h68M-34 64 h68" />
            </g>
            {/* small stumps, gold */}
            <g className="hp-gear hp-gear-gold" transform="translate(240 300) scale(0.6)">
              <path d="M0 14 V150M26 14 V150M52 14 V150M-4 10 h28M26 10 h30" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#hp-p-gear)" />
      </svg>
      <div className="hp-bg-glow hp-bg-glow-a" />
      <div className="hp-bg-glow hp-bg-glow-b" />
      <div className="hp-bg-glow hp-bg-glow-c" />
      <div className="hp-bg-vignette" />
    </div>
  );
}


/* ------------------------------------------------------------------ */
/* Logo clean-up. Some franchise PNGs ship with an opaque white square */
/* behind the crest, and some carry uneven padding. Each logo is drawn */
/* once to a canvas: a white background connected to the image border  */
/* is made transparent (logos that are already transparent are left    */
/* untouched), then the crest is centred and scaled so its farthest     */
/* pixel sits inside the round badge, so no logo is cropped or          */
/* stretched. If a logo cannot be read (e.g. a CDN without CORS), the   */
/* original image is shown inset so the circle cannot clip it.          */
/* ------------------------------------------------------------------ */
const LOGO_OUT = 256;
const logoCache = new Map(); // src -> processed data URL, or null = use original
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
  const image = ctx.getImageData(0, 0, w, h); // throws when the image is cross-origin tainted
  const px = image.data;

  const isWhite = (p) => {
    const i = p * 4;
    const mn = Math.min(px[i], px[i + 1], px[i + 2]);
    const mx = Math.max(px[i], px[i + 1], px[i + 2]);
    return px[i + 3] > 200 && mn >= 226 && mx - mn <= 30;
  };
  const isClear = (p) => px[p * 4 + 3] < 10;

  // Only strip white when the border is mostly opaque white (a real white backdrop).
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
    // Soften the light anti-aliased fringe left next to the removed backdrop.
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

  // Bounding box of the visible crest.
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
    return () => {
      alive = false;
    };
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
    <span className="hp-team-mark" style={{ background: team.color, width: size, height: size }}>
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
  // Room name and bid timer are no longer shown; their defaults are still sent on room creation.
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

  const stepIndex = step - 1;
  const progressPct = (stepIndex / (STEPS.length - 1)) * 100;
  const retentionLabel = auctionType === "mini" ? "Supplied IPL 2026 retained players" : effectiveRetentionMode === "CUSTOM_2024" ? "Custom IPL 2024 Strategy" : "Official IPL 2025 Retentions";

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
    <div className="pro-home-screen" id="top">
      <StadiumBackground bgRef={bgRef} />

      <div className="hp-shell">
        <nav className="hp-nav" aria-label="Main navigation">
          <a className="hp-brand" href="#top" aria-label="IPL Auction Simulator home">
            <span className="hp-brand-mark">IPL</span>
            <span className="hp-brand-name">Auction Simulator</span>
          </a>
          <div className="hp-nav-links">
            <a className="hp-nav-link" href="#top" aria-current="page">Home</a>
            <button type="button" className="hp-nav-link" onClick={() => setShowDevModal(true)}>About</button>
          </div>
          <span className={`hp-nav-live ${hasRooms ? "is-on" : ""}`}>
            <span className="hp-live-dot" aria-hidden="true" />
            {hasRooms ? `${publicRooms.length} live room${publicRooms.length === 1 ? "" : "s"}` : "Season 2025 · 2026"}
          </span>
        </nav>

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
            <span className="hp-live-dot is-on" aria-hidden="true" />
            Invite for room <strong>{joinCodeInput}</strong> detected. Enter your name and pick a franchise to join.
          </div>
        )}

        <section className="hp-stage" aria-live="polite">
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
                <button type="button" className="hp-btn hp-btn-primary" onClick={() => setStep(2)}>
                  Continue
                </button>
              )}
              {step === 2 && (
                <button type="button" className="hp-btn hp-btn-primary" onClick={() => setStep(3)}>
                  Continue to Franchise
                </button>
              )}
              {step === 3 && (
                <button type="button" className="hp-btn hp-btn-primary" onClick={continueFromFranchise}>
                  Continue
                </button>
              )}
              {step === 4 && (
                <button type="button" className="hp-link-btn hp-stage-back" onClick={() => setStep(3)}>
                  ← Change franchise
                </button>
              )}
            </div>

            <div className="hp-stage-main">
              {/* STEP 1: AUCTION EDITION */}
              {step === 1 && (
                <div className="hp-options" role="radiogroup" aria-label="Auction edition">
                  {AUCTIONS.map((auction, i) => {
                    const chosen = auctionType === auction.id;
                    return (
                      <button key={auction.id} type="button" role="radio" aria-checked={chosen}
                        className={`hp-option ${chosen ? "is-selected" : ""}`}
                        onClick={() => setAuctionType(auction.id)}>
                        <span className="hp-option-top">
                          <span className="hp-option-index">{`0${i + 1}`}</span>
                          <span className="hp-option-state">{chosen ? "Selected" : "Select"}</span>
                        </span>
                        <span className="hp-option-icon" aria-hidden="true"><RuleIcon name="format" size={26} /></span>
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

              {/* STEP 2: EDITION RETENTION SETUP */}
              {step === 2 && (
                <div className="hp-retention">
                  {auctionType === "mega" ? (
                    <div className="hp-options" role="radiogroup" aria-label="Retention mode">
                      <button type="button" role="radio" aria-checked={effectiveRetentionMode === "OFFICIAL_2025"}
                        className={`hp-option is-official ${effectiveRetentionMode === "OFFICIAL_2025" ? "is-selected" : ""}`}
                        onClick={() => setEffectiveRetentionMode("OFFICIAL_2025")}>
                        <span className="hp-option-top">
                          <span className="hp-option-index">01 / Verified rosters</span>
                          <span className="hp-option-state">{effectiveRetentionMode === "OFFICIAL_2025" ? "Selected" : "Choose official"}</span>
                        </span>
                        <span className="hp-option-icon" aria-hidden="true"><RuleIcon name="rtm" size={26} /></span>
                        <strong className="hp-option-title">Official Retention</strong>
                        <small className="hp-option-blurb">Use the supplied IPL 2025 retentions and existing 2025 rules.</small>
                      </button>
                      <button type="button" role="radio" aria-checked={effectiveRetentionMode === "CUSTOM_2024"}
                        className={`hp-option is-custom ${effectiveRetentionMode === "CUSTOM_2024" ? "is-selected" : ""}`}
                        onClick={() => setEffectiveRetentionMode("CUSTOM_2024")}>
                        <span className="hp-option-top">
                          <span className="hp-option-index">02 / Build your own squad</span>
                          <span className="hp-option-state">{effectiveRetentionMode === "CUSTOM_2024" ? "Selected" : "Choose custom"}</span>
                        </span>
                        <span className="hp-option-icon" aria-hidden="true"><RuleIcon name="format" size={26} /></span>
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

              {/* STEP 3: MANAGER + FRANCHISE */}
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
                          <TeamMark team={team} size={44} broken={brokenLogos[team.code]} onError={markBroken} />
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

              {/* STEP 4: CREATE + JOIN */}
              {step === 4 && (
                <div className="hp-final">
                  <div className="hp-summary" style={teamVars(selectedTeamMeta)}>
                    <div className="hp-summary-head">
                      <TeamMark team={selectedTeamMeta} size={52} broken={brokenLogos[selectedTeamMeta.code]} onError={markBroken} />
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
                      <label className="hp-room-cash"><input type="checkbox" checked={allowCashTrades} onChange={event => setAllowCashTrades(event.target.checked)} /> Allow cash in trades</label>
                    </div>
                    <button type="button" className="hp-btn hp-btn-create" onClick={handleCreateRoom} disabled={isStarting}>
                      {isStarting ? "Creating room..." : "Create Auction Room"}
                    </button>
                  </div>

                  <div className={`hp-final-col hp-join ${hasInviteCodeInUrl ? "is-invited" : ""}`}>
                    <span className="hp-eyebrow">Or join an existing room</span>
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
                    <span id="hp-code-hint" className={`hp-code-hint ${codeLen === 6 ? "is-ready" : ""}`}>
                      {codeLen === 6 ? "Code looks good" : codeLen > 0 ? `${6 - codeLen} more character${6 - codeLen === 1 ? "" : "s"} needed` : "Ask the host for the 6-character code"}
                    </span>
                    <button type="button" className="hp-btn hp-btn-join" onClick={handleJoinRoom} disabled={isJoining}>
                      {isJoining ? "Joining..." : "Join Room"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="hp-live" aria-labelledby="hp-live-title">
          <h2 id="hp-live-title" className="hp-live-title">
            <span className={`hp-live-dot ${hasRooms ? "is-on" : ""}`} aria-hidden="true" />
            Live public rooms
            {hasRooms && <span className="hp-live-badge">{publicRooms.length} live</span>}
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
                  <button type="button" className="hp-btn hp-btn-small" onClick={() => useRoomFromList(room.roomId)}>
                    Join
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hp-live-empty">
              <span className="hp-live-empty-icon" aria-hidden="true"><RuleIcon name="live" size={16} /></span>
              <strong>No public rooms are live right now.</strong>
              <span>Create a room and share the code, and it will appear here for others to join.</span>
            </p>
          )}
        </section>
      </div>

      {showDevModal && (
        <div className="aww-modal-overlay" onClick={() => setShowDevModal(false)}>
          <div className="aww-modal" role="dialog" aria-modal="true" aria-labelledby="hp-about-title" onClick={(e) => e.stopPropagation()}>
            <button className="aww-modal-close" aria-label="Close" onClick={() => setShowDevModal(false)}>✕</button>
            <h2 className="modal-title" id="hp-about-title">CHINMAY N</h2>
            <h4 className="modal-subtitle">LEAD ARCHITECT &amp; DEVELOPER</h4>
            <p className="modal-quote">"Building immersive digital realities, one bid at a time."</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default HomePage;