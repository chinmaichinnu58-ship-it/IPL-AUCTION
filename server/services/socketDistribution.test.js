import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { configureSocketDistribution } = require('./socketDistribution');

describe('socket distribution configuration', () => {
  it('keeps the local adapter by default', async () => {
    const io = { adapter: vi.fn() };
    expect(await configureSocketDistribution(io, {}, 'memory')).toBe('memory');
    expect(io.adapter).not.toHaveBeenCalled();
  });
  it('rejects standalone MongoDB when shared distribution is requested', async () => {
    const connection = { db: { admin: () => ({ command: async () => ({}) }) } };
    await expect(configureSocketDistribution({}, connection, 'mongo')).rejects.toThrow('replica set');
  });
  it('rejects unknown modes', async () => {
    await expect(configureSocketDistribution({}, {}, 'other')).rejects.toThrow('Unsupported');
  });
});
