import { describe, expect, it } from 'vitest';
import { shouldApplyAuctionSnapshot } from './auctionSnapshotOrder';

describe('auction snapshot ordering', () => {
  const current = { roomId: 'ROOM01', revision: 8 };
  it('accepts a newer snapshot after reconnecting', () => {
    expect(shouldApplyAuctionSnapshot(current, 'ROOM01', { roomId: 'ROOM01', revision: 10 })).toBe(true);
  });
  it('ignores duplicate, delayed and other-room snapshots', () => {
    for (const snapshot of [{ roomId: 'ROOM01', revision: 8 }, { roomId: 'ROOM01', revision: 7 }, { roomId: 'ROOM02', revision: 20 }]) {
      expect(shouldApplyAuctionSnapshot(current, 'ROOM01', snapshot)).toBe(false);
    }
  });
});
