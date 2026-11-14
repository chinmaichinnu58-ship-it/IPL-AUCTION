import { describe, expect, it } from 'vitest';
import { getInviteDestination, getRoomInviteUrl } from './roomInvite';

describe('room invitation URL', () => {
  it('keeps the canonical lobby URL and encodes the room code', () => {
    expect(getRoomInviteUrl('IPL 42', 'https://auction.example'))
      .toBe('https://auction.example/lobby/IPL%2042');
  });

  it('routes custom retention invitations to retention', () => {
    expect(getInviteDestination({ retentionMode: 'CUSTOM_2024' })).toBe('retention');
  });

  it('keeps official retention invitations on the lobby route', () => {
    expect(getInviteDestination({ retentionMode: 'OFFICIAL_2025' })).toBe('lobby');
  });

  it('sends an invitation to the live auction once the room has started', () => {
    expect(getInviteDestination({ retentionMode: 'CUSTOM_2024', status: 'IN_PROGRESS' })).toBe('auction');
  });
});
