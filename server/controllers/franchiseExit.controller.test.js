import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const controller = require('./franchiseExit.controller.js');
const Team = require('../models/Team.js');

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; }
});

const activeTeam = (size = 1) => ({
  roomId: 'ROOM01', teamName: 'CSK', edition: '2025-mega', exitStatus: 'ACTIVE', lockedLineupVersion: null,
  squad: Array.from({ length: size }, (_, index) => ({ catalogId: index + 1, playerName: `Player ${index + 1}`, role: 'BATTER', country: 'India' })),
  save: vi.fn().mockResolvedValue(undefined)
});

describe('live Playing XI drafts', () => {
  afterEach(() => vi.restoreAllMocks());

  it('allows a manager to save a one-player draft before franchise analysis', async () => {
    const team = activeTeam();
    vi.spyOn(Team, 'findOne').mockResolvedValue(team);
    const res = response();
    await controller.saveCustomLineup({
      params: { roomId: 'ROOM01', teamName: 'CSK' },
      body: { playingXI: ['2025-mega-1'], impactPlayerId: '', impactReplacesPlayerId: '' },
      roomMembership: { teamName: 'CSK', managerName: 'Manager' },
      app: { get: () => null }
    }, res);
    expect(res.statusCode).toBe(200);
    expect(team.save).toHaveBeenCalledOnce();
    expect(team.customLineup.playingXI).toEqual(['2025-mega-1']);
  });

  it('still rejects a draft containing another franchise player', async () => {
    vi.spyOn(Team, 'findOne').mockResolvedValue(activeTeam());
    const res = response();
    await controller.saveCustomLineup({
      params: { roomId: 'ROOM01', teamName: 'CSK' },
      body: { playingXI: ['other-team-player'] },
      roomMembership: { teamName: 'CSK', managerName: 'Manager' },
      app: { get: () => null }
    }, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/unique players from this franchise/i);
  });

  it.each([2, 5, 10, 11])('persists an active %i-player draft without requiring a finished auction', async size => {
    const team = activeTeam(size);
    vi.spyOn(Team, 'findOne').mockResolvedValue(team);
    const res = response();
    const playingXI = Array.from({ length: size }, (_, index) => `2025-mega-${index + 1}`);
    await controller.saveCustomLineup({
      params: { roomId: 'ROOM01', teamName: 'CSK' }, body: { playingXI },
      roomMembership: { teamName: 'CSK', managerName: 'Manager' }, app: { get: () => null }
    }, res);
    expect(res.statusCode).toBe(200);
    expect(team.customLineup.playingXI).toEqual(playingXI);
  });

  it('retains the maximum of eleven players for an active draft', async () => {
    vi.spyOn(Team, 'findOne').mockResolvedValue(activeTeam(12));
    const res = response();
    await controller.saveCustomLineup({
      params: { roomId: 'ROOM01', teamName: 'CSK' },
      body: { playingXI: Array.from({ length: 12 }, (_, index) => `2025-mega-${index + 1}`) },
      roomMembership: { teamName: 'CSK', managerName: 'Manager' }, app: { get: () => null }
    }, res);
    expect(res.statusCode).toBe(400);
  });
});
