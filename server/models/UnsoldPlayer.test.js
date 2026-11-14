import { describe, expect, it } from 'vitest';
import unsoldPlayerModule from './UnsoldPlayer.js';

const UnsoldPlayer = unsoldPlayerModule.default || unsoldPlayerModule;

describe('UnsoldPlayer indexes', () => {
  it('indexes active records and enforces one unsold record per room catalog ID', () => {
    const schemaIndexes = UnsoldPlayer.schema.indexes();
    const indexes = schemaIndexes.map(([fields]) => fields);
    expect(indexes).toContainEqual({ roomId: 1, recalled: 1, name: 1 });
    const catalogIndex = schemaIndexes.find(([fields]) => fields.roomId === 1 && fields.catalogId === 1);
    expect(catalogIndex[1]).toMatchObject({ unique: true, partialFilterExpression: { catalogId: { $type: 'number' } } });
  });
});
