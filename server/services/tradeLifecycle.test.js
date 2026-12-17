import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { cancelPendingTrades } = require('./tradeLifecycle.js');

describe('trade window closure', () => {
  it('resolves pending proposals as cancelled and returns the changed count', async () => {
    const updateMany = vi.fn().mockResolvedValue({ modifiedCount: 2 });
    const closedAt = new Date('2026-12-17T10:00:00.000Z');

    await expect(cancelPendingTrades({ updateMany }, 'ROOM12', closedAt)).resolves.toBe(2);
    expect(updateMany).toHaveBeenCalledWith(
      { roomId: 'ROOM12', status: 'pending' },
      { $set: { status: 'cancelled', respondedAt: closedAt } },
      {}
    );
  });

  it('returns zero when no pending proposal changed', async () => {
    const updateMany = vi.fn().mockResolvedValue({ modifiedCount: 0 });
    await expect(cancelPendingTrades({ updateMany }, 'ROOM12')).resolves.toBe(0);
  });
});
