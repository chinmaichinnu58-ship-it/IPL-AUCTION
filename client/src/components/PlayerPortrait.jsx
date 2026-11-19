import { useMemo, useState } from 'react';
import completeSquads from '../retention/ipl2024/completeSquads.json';
import historicalSquads from '../retention/ipl2024/ipl2024Squads.json';
import { resolvePlayerPhoto } from '../auction/playerPhoto';

const normalize = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
const initials = value => String(value || '').trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || 'PL';
const verifiedPhotos = new Map();

for (const teams of [completeSquads?.teams, historicalSquads?.teams]) {
  Object.values(teams || {}).flat().forEach(player => {
    const name = player?.name || player?.playerName;
    const photo = player?.photoUrl || player?.imageUrl || player?.image || player?.photo;
    if (name && typeof photo === 'string' && (photo.startsWith('https://') || (photo.startsWith('/') && !photo.startsWith('/player-headshots/')))) {
      const key = normalize(name);
      if (!verifiedPhotos.has(key)) verifiedPhotos.set(key, photo);
    }
  });
}

const saiSudharsanPortrait = 'https://www.iplt20.com/_next/image?url=%2Fapi%2Fteam-assets%3Fpathname%3Dplayer%252F8903%252F2879%252F74538.png%26brand%3Dipl%26fallback%3Dfallback-player-men&w=750&q=75';

function resolvePlayerPhotos(name, player = {}) {
  const key = normalize(name || player?.playerName || player?.name);
  const lookupKey = key === 'faf du plessis' ? 'f du plessis' : key;
  const explicit = [player?.photoUrl, player?.imageUrl, player?.photo, player?.image]
    .filter(value => typeof value === 'string' && (value.startsWith('https://') || (value.startsWith('/') && !value.startsWith('/player-headshots/'))));
  const mapped = verifiedPhotos.get(lookupKey);
  // The Arena resolver is the canonical portrait order.  Supplying the local
  // verified record keeps historical squad pages in sync with the live card.
  return resolvePlayerPhoto(
    { ...player, name: name || player?.playerName || player?.name, photoUrl: explicit[0] || player?.photoUrl },
    { photoUrl: mapped || (key === 'sai sudharsan' ? saiSudharsanPortrait : undefined) }
  );
}

export default function PlayerPortrait({ name, player, photoCandidates, className = '', alt, loading = 'lazy' }) {
  const candidates = useMemo(() => photoCandidates?.length ? photoCandidates : resolvePlayerPhotos(name, player), [name, player, photoCandidates]);
  const [failedCandidate, setFailedCandidate] = useState({ key: '', index: 0 });
  const key = `${normalize(name)}:${candidates.join('|')}`;
  const index = failedCandidate.key === key ? failedCandidate.index : 0;
  const src = candidates[index];
  const failed = !src;

  return (
    <span className={`player-portrait ${className} ${failed ? 'is-fallback' : ''}`} aria-label={name || 'Player'}>
      {!failed && <img src={src} alt={alt ?? name ?? 'Player'} loading={loading} decoding="async" onError={() => setFailedCandidate({ key, index: index + 1 })} />}
      {failed && <span aria-hidden="true">{initials(name)}</span>}
    </span>
  );
}
