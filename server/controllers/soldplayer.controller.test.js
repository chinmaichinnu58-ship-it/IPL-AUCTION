import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const SoldPlayer = require('../models/SoldPlayer');
const { getSoldPlayers } = require('./soldplayer.controller');
afterEach(() => vi.restoreAllMocks());

describe('sold player listing', () => {
  it('supports a bounded, room-filtered page with a total', async () => {
    const cursor = {
      sort: vi.fn().mockReturnThis(), skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(), lean: async () => [{ playerName: 'Player' }]
    };
    const find = vi.spyOn(SoldPlayer, 'find').mockReturnValue(cursor);
    vi.spyOn(SoldPlayer, 'countDocuments').mockResolvedValue(21);
    const res = { set: vi.fn().mockReturnThis(), json: vi.fn() };
    await getSoldPlayers({ query: { page: '2', limit: '10', roomId: 'room01' } }, res);
    expect(find).toHaveBeenCalledWith({ roomId: 'ROOM01' });
    expect(cursor.skip).toHaveBeenCalledWith(10);
    expect(cursor.limit).toHaveBeenCalledWith(10);
    expect(res.set).toHaveBeenCalledWith('X-Total-Count', '21');
    expect(res.json).toHaveBeenCalledWith([{ playerName: 'Player' }]);
  });
  it('rejects invalid pagination', async () => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await getSoldPlayers({ query: { page: '0', limit: '1000' } }, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});
