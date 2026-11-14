import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { auctionRecordFilter, catalogIdFor } = require('./auctionPlayerIdentity.js');

describe('auction player identity', () => {
  it('uses stable catalog IDs for modern auction records', () => {
    expect(catalogIdFor({ auctionNumber: 341 })).toBe(341);
    expect(auctionRecordFilter({ roomId: 'R123', player: { name: 'Akash Singh', auctionNumber: 341 }, nameField: 'playerName' })).toEqual({
      roomId: 'R123',
      $or: [
        { catalogId: 341 },
        { catalogId: null, playerName: 'Akash Singh' }
      ]
    });
  });

  it('falls back to the exact name for historical records without a catalog ID', () => {
    expect(auctionRecordFilter({ roomId: 'R123', player: { name: 'Mohammad Shami' }, nameField: 'playerName' })).toEqual({
      roomId: 'R123',
      playerName: 'Mohammad Shami'
    });
  });

  it('keeps same-name catalog records distinct', () => {
    const first = auctionRecordFilter({ roomId: 'R123', player: { name: 'Akash Singh', auctionNumber: 220 } });
    const second = auctionRecordFilter({ roomId: 'R123', player: { name: 'Akash Singh', auctionNumber: 341 } });
    expect(first.$or[0]).not.toEqual(second.$or[0]);
  });
});
