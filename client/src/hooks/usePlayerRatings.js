import { useEffect, useMemo, useState } from 'react';
import api from '../services/api';

const key = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const nameOf = player => typeof player === 'string' ? player : player?.playerName || player?.name || '';

export default function usePlayerRatings(players = []) {
  const names = useMemo(() => [...new Set((players || []).map(nameOf).filter(Boolean))], [players]);
  const signature = names.map(key).sort().join('|');
  const [ratings, setRatings] = useState({});

  useEffect(() => {
    let active = true;
    if (!names.length) { setRatings({}); return () => { active = false; }; }
    Promise.all(names.map(async name => {
      try {
        const { data } = await api.get('/ratings/lookup', { params: { name } });
        return [key(name), data];
      } catch { return [key(name), null]; }
    })).then(entries => { if (active) setRatings(Object.fromEntries(entries)); });
    return () => { active = false; };
  }, [signature]);

  return { ratings, ratingFor: player => ratings[key(nameOf(player))] || null };
}
