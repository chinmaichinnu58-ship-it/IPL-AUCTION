import { useEffect, useMemo, useState } from 'react';
import api from '../services/api';

const key = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const nameOf = player => typeof player === 'string' ? player : player?.playerName || player?.name || '';

export default function usePlayerRatings(players = []) {
  const descriptors = useMemo(() => {
    const seen = new Map();
    for (const entry of (players || [])) {
      const name = nameOf(entry);
      const norm = key(name);
      if (!norm || seen.has(norm)) continue;
      if (typeof entry === 'string') {
        seen.set(norm, { name });
      } else {
        seen.set(norm, {
          name,
          ...(entry?.catalogId != null ? { catalogId: entry.catalogId } : {}),
          ...(entry?.auctionNumber != null ? { auctionNumber: entry.auctionNumber } : {}),
          ...(entry?.country ? { country: entry.country } : {}),
          ...(entry?.role ? { role: entry.role } : {})
        });
      }
    }
    return [...seen.entries()];
  }, [players]);

  const signature = JSON.stringify(descriptors);
  const [ratings, setRatings] = useState({});

  useEffect(() => {
    let active = true;
    const entries = JSON.parse(signature);
    if (!entries.length) return () => { active = false; };

    api.post('/ratings/batch', { players: entries.map(([, item]) => item) })
      .then(({ data }) => {
        if (!active) return;
        const map = {};
        const payloadMap = data?.ratings && !Array.isArray(data.ratings) ? data.ratings : {};
        for (const [norm] of entries) {
          map[norm] = payloadMap[norm] || null;
        }
        setRatings(map);
      })
      .catch(() => {
        if (active) setRatings({});
      });

    return () => { active = false; };
  }, [signature]);

  const visibleKeys = new Set(descriptors.map(([norm]) => norm));
  return { ratings, ratingFor: player => visibleKeys.has(key(nameOf(player))) ? ratings[key(nameOf(player))] || null : null };
}
