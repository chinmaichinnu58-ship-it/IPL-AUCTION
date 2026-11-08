import { describe, expect, it } from 'vitest';
import unsoldPlayerModule from './UnsoldPlayer.js';

const UnsoldPlayer = unsoldPlayerModule.default || unsoldPlayerModule;

describe('UnsoldPlayer indexes', () => {
  it('indexes room, recalled status and name for room-scoped distinct counts', () => {
    const indexes = UnsoldPlayer.schema.indexes().map(([fields]) => fields);
    expect(indexes).toContainEqual({ roomId: 1, recalled: 1, name: 1 });
  });
});
