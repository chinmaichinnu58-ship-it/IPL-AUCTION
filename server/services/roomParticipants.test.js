import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { countHumanParticipants } = require('./roomParticipants.js');

describe('human room participant count', () => {
  it('includes the host and claimed human managers but excludes vacancies and AI managers', () => {
    expect(countHumanParticipants([
      { userType: 'HOST', userId: 'Host' },
      { userType: 'MANAGER', userId: 'Manager' },
      { userType: 'MANAGER', userId: '' },
      { userType: 'AI', userId: 'AI Manager', aiBot: true },
      { userType: 'MANAGER', userId: 'Legacy bot', aiBot: true }
    ])).toBe(2);
  });

  it('handles missing room assignments', () => {
    expect(countHumanParticipants()).toBe(0);
  });
});
