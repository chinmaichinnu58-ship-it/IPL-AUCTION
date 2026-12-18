import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useRoomSocket from '../hooks/useRoomSocket';
import PlayerPortrait from './PlayerPortrait';
import completeSquads from '../retention/ipl2024/completeSquads.json';
import historicalSquads from '../retention/ipl2024/ipl2024Squads.json';
import { resolvePlayerPhoto } from '../auction/playerPhoto';
import './SeasonCaptainAnnouncement.css';

const TEAM_THEMES = {
  CSK: {
    name: 'Chennai Super Kings',
    tagline: 'WHISTLE PODU • 5X CHAMPIONS',
    primary: '#f5c542',
    accent: '#005fa2',
    accentGlow: 'rgba(245, 197, 66, 0.48)',
    floodlight: 'rgba(245, 197, 66, 0.38)',
    stageTint: 'rgba(245, 197, 66, 0.22)'
  },
  MI: {
    name: 'Mumbai Indians',
    tagline: 'FIVE-TIME CHAMPIONS',
    primary: '#004ba0',
    accent: '#d4af37',
    accentGlow: 'rgba(212, 175, 55, 0.46)',
    floodlight: 'rgba(212, 175, 55, 0.34)',
    stageTint: 'rgba(30, 120, 211, 0.28)'
  },
  RCB: {
    name: 'Royal Challengers Bengaluru',
    tagline: 'PLAY BOLD • BENGALURU PRIDE',
    primary: '#ef3340',
    accent: '#d4af37',
    accentGlow: 'rgba(239, 51, 64, 0.48)',
    floodlight: 'rgba(239, 51, 64, 0.36)',
    stageTint: 'rgba(196, 18, 48, 0.28)'
  },
  KKR: {
    name: 'Kolkata Knight Riders',
    tagline: 'KORBO LORBO JEETBO • 3X CHAMPIONS',
    primary: '#7d56c2',
    accent: '#d4af37',
    accentGlow: 'rgba(212, 175, 55, 0.45)',
    floodlight: 'rgba(125, 86, 194, 0.42)',
    stageTint: 'rgba(92, 54, 156, 0.3)'
  },
  SRH: {
    name: 'Sunrisers Hyderabad',
    tagline: 'ORANGE ARMY • RISE UP TO EVERY CHALLENGE',
    primary: '#f47a20',
    accent: '#ffb347',
    accentGlow: 'rgba(244, 122, 32, 0.5)',
    floodlight: 'rgba(244, 122, 32, 0.38)',
    stageTint: 'rgba(244, 122, 32, 0.24)'
  },
  DC: {
    name: 'Delhi Capitals',
    tagline: 'ROAR MACHA • CAPITAL CITY PRIDE',
    primary: '#2877d4',
    accent: '#ef3340',
    accentGlow: 'rgba(40, 119, 212, 0.48)',
    floodlight: 'rgba(40, 119, 212, 0.38)',
    stageTint: 'rgba(0, 76, 151, 0.28)'
  },
  PBKS: {
    name: 'Punjab Kings',
    tagline: 'SADDA PUNJAB • PASSIONATE SPIRIT',
    primary: '#d71920',
    accent: '#d4af37',
    accentGlow: 'rgba(215, 25, 32, 0.48)',
    floodlight: 'rgba(215, 25, 32, 0.36)',
    stageTint: 'rgba(215, 25, 32, 0.26)'
  },
  GT: {
    name: 'Gujarat Titans',
    tagline: 'AAVA DE • TITAN SPIRIT',
    primary: '#3aa7df',
    accent: '#d1ab3e',
    accentGlow: 'rgba(209, 171, 62, 0.44)',
    floodlight: 'rgba(58, 167, 223, 0.34)',
    stageTint: 'rgba(27, 46, 78, 0.34)'
  },
  LSG: {
    name: 'Lucknow Super Giants',
    tagline: 'AB APNI BAARI HAI • SUPER GIANTS',
    primary: '#39c6db',
    accent: '#f47a20',
    accentGlow: 'rgba(57, 198, 219, 0.45)',
    floodlight: 'rgba(57, 198, 219, 0.34)',
    stageTint: 'rgba(0, 87, 160, 0.28)'
  },
  RR: {
    name: 'Rajasthan Royals',
    tagline: 'HALLA BOL • ROYAL HERITAGE',
    primary: '#e8458b',
    accent: '#3b6fe0',
    accentGlow: 'rgba(232, 69, 139, 0.48)',
    floodlight: 'rgba(232, 69, 139, 0.36)',
    stageTint: 'rgba(232, 69, 139, 0.24)'
  }
};

const DEFAULT_THEME = {
  name: '',
  tagline: 'OFFICIAL FRANCHISE ANNOUNCEMENT',
  primary: '#b9f66a',
  accent: '#d4af37',
  accentGlow: 'rgba(212, 175, 55, 0.45)',
  floodlight: 'rgba(212, 175, 55, 0.3)',
  stageTint: 'rgba(30, 58, 138, 0.25)'
};

const DUST_PARTICLES = [
  { top: '18%', left: '16%', size: 8, delay: '0s' },
  { top: '34%', left: '26%', size: 6, delay: '1.5s' },
  { top: '52%', left: '13%', size: 10, delay: '3s' },
  { top: '24%', right: '20%', size: 5, delay: '0.8s' },
  { top: '42%', right: '14%', size: 11, delay: '2.2s' },
  { top: '68%', right: '24%', size: 6, delay: '4s' },
  { top: '76%', left: '28%', size: 8, delay: '2.8s' }
];

const LOW_RES_PORTRAIT_THRESHOLD = 320;
const SAI_SUDHARSAN_PORTRAIT =
  'https://www.iplt20.com/_next/image?url=%2Fapi%2Fteam-assets%3Fpathname%3Dplayer%252F8903%252F2879%252F74538.png%26brand%3Dipl%26fallback%3Dfallback-player-men&w=750&q=75';

const normalizeName = value =>
  String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

const isUsablePhotoUrl = value =>
  typeof value === 'string' &&
  (value.startsWith('https://') || (value.startsWith('/') && !value.startsWith('/player-headshots/')));

const VERIFIED_PHOTOS = new Map();
for (const teams of [completeSquads?.teams, historicalSquads?.teams]) {
  Object.values(teams || {})
    .flat()
    .forEach(player => {
      const name = player?.name || player?.playerName;
      const photo = player?.photoUrl || player?.imageUrl || player?.image || player?.photo;
      if (name && isUsablePhotoUrl(photo)) {
        const key = normalizeName(name);
        if (!VERIFIED_PHOTOS.has(key)) VERIFIED_PHOTOS.set(key, photo);
      }
    });
}

function isEspnImageUrl(url) {
  return /(?:^https?:\/\/)?(?:[^/]*\.)?(?:hscicdn\.com|espncdn\.com|imgci\.com)\//i.test(String(url || ''));
}

function extractUrlWidth(url) {
  const value = String(url || '');
  const patterns = [
    /t_ds_(?:square_)?w_(\d+)/i,
    /[?&]w=(\d+)/i,
    /(?:^|[,/_-])w_(\d+)/i,
    /\/(\d{3,4})x(\d{3,4})(?:[/?#.]|$)/i
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  const heightToken = value.match(/t_h_(\d+)(_2x)?/i);
  if (heightToken) {
    const base = Number(heightToken[1]);
    if (Number.isFinite(base) && base > 0) return heightToken[2] ? base * 2 : base;
  }
  return null;
}

function deriveEspn600Rendition(url) {
  const value = String(url || '');
  if (!isEspnImageUrl(value)) return null;

  const existingWidth = extractUrlWidth(value);
  if (existingWidth !== null && existingWidth >= 600) return null;

  if (/hscicdn\.com\/image\/upload\//i.test(value)) {
    if (/t_ds_(?:square_)?w_\d+/i.test(value)) {
      return value.replace(/t_ds_(?:square_)?w_\d+/i, 't_ds_w_600').replace(/,q_\d+/i, '');
    }
    if (/t_h_\d+(?:_2x)?/i.test(value)) {
      return value.replace(/t_h_\d+(?:_2x)?/i, 't_ds_w_600');
    }
  }

  if (/espncdn\.com\/combiner\/i/i.test(value) && /[?&]w=\d+/i.test(value)) {
    try {
      const parsed = new URL(value);
      const currentW = Number(parsed.searchParams.get('w'));
      const currentH = Number(parsed.searchParams.get('h'));
      if (Number.isFinite(currentW) && currentW > 0 && currentW < 600) {
        parsed.searchParams.set('w', '600');
        if (Number.isFinite(currentH) && currentH > 0) {
          parsed.searchParams.set('h', String(Math.round((currentH * 600) / currentW)));
        }
        return parsed.toString();
      }
    } catch {
      return null;
    }
  }

  return null;
}

function scorePhotoCandidate(url, isDerived = false) {
  const espn = isEspnImageUrl(url);
  const width = extractUrlWidth(url);

  if (espn && width !== null && width >= 600) {
    return isDerived ? 86 : 100;
  }
  if (width !== null && width >= 600) {
    return 92;
  }
  if (espn && (width === null || width >= 400)) {
    return 76;
  }
  if (/iplt20\.com/i.test(url) && (width === null || width >= 400)) {
    return 74;
  }
  if (width !== null && width < 360) {
    return 25;
  }
  if (/(?:thumb|small|avatar|tiny)/i.test(url)) {
    return 20;
  }
  return 55;
}

function resolveHighResCaptainPhotos(name, player = {}) {
  const key = normalizeName(name || player?.playerName || player?.name);
  const lookupKey = key === 'faf du plessis' ? 'f du plessis' : key;
  const explicit = [player?.photoUrl, player?.imageUrl, player?.photo, player?.image].filter(isUsablePhotoUrl);
  const mapped = VERIFIED_PHOTOS.get(lookupKey);

  const resolved = resolvePlayerPhoto(
    { ...player, name: name || player?.playerName || player?.name, photoUrl: explicit[0] || player?.photoUrl },
    { photoUrl: mapped || (key === 'sai sudharsan' ? SAI_SUDHARSAN_PORTRAIT : undefined) }
  );

  const baseList = [
    ...(Array.isArray(resolved) ? resolved : typeof resolved === 'string' ? [resolved] : []),
    ...explicit,
    ...(mapped ? [mapped] : [])
  ].filter(Boolean);

  const hasExistingEspn600 = baseList.some(url => {
    const width = extractUrlWidth(url);
    return isEspnImageUrl(url) && width !== null && width >= 600;
  });

  const seen = new Set();
  const scored = [];
  let order = 0;

  const pushCandidate = (url, isDerived = false) => {
    if (typeof url !== 'string' || !url.trim() || seen.has(url)) return;
    seen.add(url);
    scored.push({
      url,
      score: scorePhotoCandidate(url, isDerived),
      order: order++
    });
  };

  baseList.forEach(url => {
    if (!hasExistingEspn600) {
      const upgraded = deriveEspn600Rendition(url);
      if (upgraded) pushCandidate(upgraded, true);
    }
    pushCandidate(url, false);
  });

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.map(item => item.url);
}

function splitCaptainName(fullName) {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length <= 1) {
    return { givenName: '', primaryName: parts[0] || '' };
  }
  return {
    givenName: parts.slice(0, -1).join(' '),
    primaryName: parts[parts.length - 1]
  };
}

function formatSeasonLabels(seasonKey) {
  const raw = String(seasonKey || '').trim();
  if (!raw) {
    return { pill: 'UPCOMING SEASON', badge: 'NEW SEASON' };
  }
  const upper = raw.toUpperCase();
  if (/^\d{4}$/.test(upper)) {
    return { pill: `IPL SEASON ${upper}`, badge: `SEASON ${upper}` };
  }
  const hasSeason = upper.includes('SEASON');
  return {
    pill: upper.includes('IPL') ? upper : `IPL ${hasSeason ? upper : `SEASON ${upper}`}`,
    badge: upper
  };
}

export default function SeasonCaptainAnnouncement({ roomCode, userTeam, isHost }) {
  const socket = useRoomSocket(roomCode, userTeam, isHost);
  const [announcement, setAnnouncement] = useState(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [portraitMetrics, setPortraitMetrics] = useState(null);
  const timeout = useRef(null);
  const shownEvent = useRef('');
  const portraitViewportRef = useRef(null);

  const dismiss = useCallback(() => {
    window.clearTimeout(timeout.current);
    setAnnouncement(null);
  }, []);

  useEffect(() => {
    const show = event => {
      if (String(event?.roomId || '').toUpperCase() !== String(roomCode || '').toUpperCase() || !event?.captain?.playerName) {
        return;
      }
      const eventKey = `${event.roomId}|${event.teamName}|${event.captain.seasonKey}|${event.captain.confirmedAt || ''}|${event.captain.playerName}`;
      if (shownEvent.current === eventKey) return;
      shownEvent.current = eventKey;
      setLogoFailed(false);
      setPortraitMetrics(null);
      setAnnouncement(event);
      window.clearTimeout(timeout.current);
      timeout.current = window.setTimeout(() => setAnnouncement(null), 7000);
    };
    socket.on('seasonCaptainConfirmed', show);
    return () => {
      socket.off('seasonCaptainConfirmed', show);
      window.clearTimeout(timeout.current);
    };
  }, [roomCode, socket]);

  useEffect(() => {
    if (!announcement) return undefined;
    const handleKeyDown = event => {
      if (event.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [announcement, dismiss]);

  const captain = announcement?.captain;
  const teamName = announcement?.teamName;
  const teamCode = String(teamName || '').trim().toUpperCase();
  const revealKey = announcement
    ? `${teamCode}-${captain.playerName}-${captain.confirmedAt || captain.seasonKey || ''}`
    : '';

  const captainPhotoCandidates = useMemo(() => {
    if (!captain?.playerName) return [];
    return resolveHighResCaptainPhotos(captain.playerName, captain);
  }, [captain]);

  useEffect(() => {
    const viewport = portraitViewportRef.current;
    if (!viewport || !announcement) return undefined;

    const measureImage = img => {
      if (!img || img.tagName !== 'IMG') return;
      const width = img.naturalWidth || 0;
      const height = img.naturalHeight || 0;
      if (width <= 0 || height <= 0) return;
      setPortraitMetrics({
        width,
        height,
        isLowRes: Math.min(width, height) < LOW_RES_PORTRAIT_THRESHOLD
      });
    };

    const handleLoad = event => measureImage(event.target);
    const handleError = event => {
      if (event.target?.tagName === 'IMG') {
        setPortraitMetrics(null);
      }
    };

    viewport.addEventListener('load', handleLoad, true);
    viewport.addEventListener('error', handleError, true);

    const existingImg = viewport.querySelector('img');
    if (existingImg?.complete && existingImg.naturalWidth > 0) {
      measureImage(existingImg);
    }

    return () => {
      viewport.removeEventListener('load', handleLoad, true);
      viewport.removeEventListener('error', handleError, true);
    };
  }, [announcement, revealKey, captainPhotoCandidates]);

  if (!announcement) return null;

  const theme = TEAM_THEMES[teamCode] || DEFAULT_THEME;
  const fullTeamName = theme.name || teamName || 'FRANCHISE';
  const { givenName, primaryName } = splitCaptainName(captain.playerName);
  const season = formatSeasonLabels(captain.seasonKey);
  const roleLabel = String(captain.role || '').trim().toUpperCase() || 'TEAM CAPTAIN';
  const isNativePortrait = Boolean(portraitMetrics?.isLowRes);

  const themeVars = {
    '--captain-primary': '#ffffff',
    '--captain-accent': '#cbd5e1',
    '--captain-glow': 'rgba(255, 255, 255, 0.2)',
    '--captain-floodlight': 'rgba(255, 255, 255, 0.14)',
    '--captain-stage-tint': 'rgba(255, 255, 255, 0.08)'
  };

  const viewportVars = isNativePortrait
    ? {
        '--portrait-native-w': `${portraitMetrics.width}px`,
        '--portrait-native-h': `${portraitMetrics.height}px`
      }
    : undefined;

  return (
    <div
      className="season-captain-overlay"
      style={themeVars}
      role="dialog"
      aria-modal="true"
      aria-labelledby="season-captain-heading"
      onClick={dismiss}
    >
      <div className="season-captain-atmosphere" aria-hidden="true">
        <div className="season-captain-bokeh" />
        <div className="season-captain-grid" />
        <div className="season-captain-floodlight season-captain-floodlight--left" />
        <div className="season-captain-floodlight season-captain-floodlight--right" />
        <div className="season-captain-beam season-captain-beam--left" />
        <div className="season-captain-beam season-captain-beam--right" />
        <div className="season-captain-core-glow" />
        {DUST_PARTICLES.map((particle, index) => (
          <span
            key={index}
            className="season-captain-particle"
            style={{
              top: particle.top,
              left: particle.left,
              right: particle.right,
              width: `${particle.size}px`,
              height: `${particle.size}px`,
              animationDelay: particle.delay
            }}
          />
        ))}
      </div>

      <div className="season-captain-stage" key={revealKey}>
        <header className="season-captain-header" onClick={event => event.stopPropagation()}>
          <div className="season-captain-pills">
            <div className="season-captain-pill season-captain-pill--season">
              <span className="season-captain-live-dot" aria-hidden="true" />
              <span>{season.pill}</span>
            </div>
            <div className="season-captain-pill">
              <span>OFFICIAL FRANCHISE COMMUNIQUÉ</span>
            </div>
          </div>

          <div className="season-captain-brand">
            <div className="season-captain-crest">
              {!logoFailed && teamCode ? (
                <img
                  className="season-captain-logo"
                  src={`/logos/${teamCode.toLowerCase()}.png`}
                  alt={`${fullTeamName} logo`}
                  onError={() => setLogoFailed(true)}
                />
              ) : (
                <svg className="season-captain-monogram" viewBox="0 0 100 100" aria-hidden="true">
                  <path
                    d="M50 6 L88 25 L88 68 L50 94 L12 68 L12 25 Z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    d="M50 17 L78 32 L78 63 L50 82 L22 63 L22 32 Z"
                    fill="currentColor"
                    fillOpacity="0.16"
                  />
                  <text
                    x="50"
                    y="58"
                    textAnchor="middle"
                    fill="currentColor"
                    fontSize={teamCode.length > 3 ? '24' : '30'}
                    fontWeight="900"
                  >
                    {teamCode || 'IPL'}
                  </text>
                </svg>
              )}
            </div>

            <div className="season-captain-brand-copy">
              <span className="season-captain-brand-kicker">{theme.tagline}</span>
              <div className="season-captain-brand-name">
                <span>{fullTeamName}</span>
                <svg className="season-captain-verified" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                    clipRule="evenodd"
                  />
                </svg>
              </div>
            </div>
          </div>

          <h1 id="season-captain-heading" className="season-captain-headline">
            INTRODUCING YOUR SEASON CAPTAIN
          </h1>

          <div className="season-captain-era" aria-hidden="true">
            <span className="season-captain-era-line" />
            <span className="season-captain-era-text">A NEW ERA BEGINS</span>
            <span className="season-captain-era-line" />
          </div>
        </header>

        <section className="season-captain-centre" onClick={event => event.stopPropagation()}>
          <div className="season-captain-portrait-column">
            <div className="season-captain-halo" aria-hidden="true" />

            <div className="season-captain-crown" aria-hidden="true">
              <div className="season-captain-crown-ring">
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M5 16L3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm14 3c0 .6-.4 1-1 1H6c-.6 0-1-.4-1-1v-1h14v1z" />
                </svg>
              </div>
            </div>

            <div className="season-captain-frame-shell">
              <div className="season-captain-frame">
                <div className="season-captain-armband-tag">OFFICIAL CAPTAIN&apos;S ARMBAND</div>

                <div
                  ref={portraitViewportRef}
                  style={viewportVars}
                  className={`season-captain-portrait-viewport${isNativePortrait ? ' season-captain-portrait-viewport--native' : ''}`}
                >
                  <PlayerPortrait
                    name={captain.playerName}
                    player={captain}
                    photoCandidates={captainPhotoCandidates.length ? captainPhotoCandidates : undefined}
                    className="season-captain-portrait"
                    loading="eager"
                  />
                  <div className="season-captain-vignette" aria-hidden="true" />

                  <div className="season-captain-inframe-bar">
                    <div className="season-captain-inframe-role">
                      <span className="season-captain-c-mark" aria-hidden="true">C</span>
                      <span>{roleLabel}</span>
                    </div>
                    {teamCode && <span className="season-captain-inframe-code">{teamCode}</span>}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="season-captain-details">
            <div className="season-captain-badge-row">
              <div className="season-captain-official-badge">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 2l2.4 7.4h7.6l-6.2 4.5 2.4 7.4-6.2-4.5-6.2 4.5 2.4-7.4-6.2-4.5h7.6z" />
                </svg>
                <span>OFFICIAL TEAM CAPTAIN</span>
              </div>
              <span className="season-captain-season-tag">{season.badge}</span>
            </div>

            <div className="season-captain-name-block">
              {givenName && <span className="season-captain-given-name">{givenName}</span>}
              <h2 className="season-captain-primary-name">{primaryName}</h2>
            </div>

            <div className="season-captain-supporting">
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
              </svg>
              <span>LEADING THE TEAM INTO THE NEW SEASON</span>
            </div>

            <div className="season-captain-accent-rule" aria-hidden="true" />
          </div>
        </section>

        <footer className="season-captain-footer" onClick={event => event.stopPropagation()}>
          <div className="season-captain-footer-meta">
            <span className="season-captain-footer-dot" aria-hidden="true" />
            <strong className="season-captain-footer-team">{fullTeamName} CRICKET OPERATIONS</strong>
            <span className="season-captain-footer-sep" aria-hidden="true">•</span>
            <span className="season-captain-footer-status">CONFIRMED ROSTER SUBMISSION</span>
          </div>

          <button type="button" className="season-captain-dismiss" onClick={dismiss}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
            <span>CLOSE ANNOUNCEMENT</span>
          </button>
        </footer>
      </div>

      <div className="season-captain-progress" aria-hidden="true">
        <span className="season-captain-progress-fill" key={revealKey} />
      </div>
    </div>
  );
}