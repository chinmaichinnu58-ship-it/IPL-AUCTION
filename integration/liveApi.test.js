import { describe, expect, it } from 'vitest';

const apiUrl = String(process.env.INTEGRATION_API_URL || '').replace(/\/$/, '');

describe.skipIf(!apiUrl)('read-only live API integration', () => {
  it('reports that the API is healthy', async () => {
    const response = await fetch(`${apiUrl}/health`);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ status: 'ok' });
  });
});
