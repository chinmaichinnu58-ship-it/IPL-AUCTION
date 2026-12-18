import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
const require = createRequire(import.meta.url);
const { remainingRTMSeconds, legacyRTMDeadline } = require('./rtmDeadline');

describe('RTM deadline', () => {
  it('derives the same remaining time for independent clocks at the same instant', () => {
    expect(remainingRTMSeconds(13000, 4200)).toBe(9);
    expect(remainingRTMSeconds(13000, 4200)).toBe(9);
  });
  it('expires at the deadline and stays expired after a restart', () => {
    expect(remainingRTMSeconds(13000, 13000)).toBe(0);
    expect(remainingRTMSeconds(13000, 40000)).toBe(0);
  });
  it('converts a legacy remaining time to an absolute deadline', () => {
    expect(legacyRTMDeadline(12, 1000)).toBe(13000);
    expect(legacyRTMDeadline(-1, 1000)).toBe(1000);
  });
});
