const AuctionRoom = require('../models/AuctionRoom');
const Team = require('../models/Team');
const TEAMS = require('../../shared/teams.json');
const { resolveEdition } = require('../services/auctionEdition');
const AIBotManager = require('../models/AIBotManager');
const AuctionState = require('../models/AuctionState');
const { TEAM_STRATEGIES, PROFILES, assessFranchise } = require('../services/aiAuctionManager');
const { buildAssignmentFilter, buildAssignmentPipeline } = require('../services/aiBotAssignment');
const { resolveEdition: getEdition, EDITIONS } = require('../services/auctionEdition');
const { isValidRoomSession, findRoomSessionMembership } = require('../services/sessionAuth');
const { countHumanParticipants } = require('../services/roomParticipants');

exports.getLobby = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || '').trim().toUpperCase();
    const room = await AuctionRoom.findOne({ roomCode: roomId }).lean();
    if (!room) return res.status(404).json({ success: false, message: 'Auction room not found.' });
    const teams = await Team.find({ roomId }).lean();
    const teamByCode = new Map(teams.map(team => [team.teamName, team]));
    const participants = (room.teams || []).map(entry => {
      const team = teamByCode.get(entry.teamName);
      const meta = TEAMS.find(item => item.code === entry.teamName);
      return {
        code: entry.teamName,
        name: meta?.name || entry.teamName,
        accent: meta?.accent || '#64748b',
        logo: meta?.logo || '',
        available: !entry.userId,
        managerName: entry.userId || '',
        isAI: entry.userType === 'AI' || entry.aiBot === true,
        strategy: entry.userType === 'AI' ? (PROFILES[entry.aiStrategy || TEAM_STRATEGIES[entry.teamName]]?.label || 'Balanced strategy') : null,
        isHost: entry.userType === 'HOST',
        squadCount: team?.squad?.length || 0,
        purse: team?.purse || 0
      };
    });
    const token = req.get('x-session-token');
    const membership = await isValidRoomSession(
      roomId,
      String(req.get('x-team-name') || '').trim().toUpperCase(),
      String(req.get('x-manager-name') || '').trim(),
      token
    ) || await findRoomSessionMembership(roomId, token);
    const humanParticipantCount = countHumanParticipants(room.teams || []);
    return res.json({
      success: true,
      room: { roomId, roomName: room.roomName, auctionType: room.auctionType, edition: resolveEdition(room), retentionMode: room.retentionMode, host: room.host, status: room.auctionStatus, aiAssignmentsLocked: Boolean(room.aiAssignmentsLocked), participantCount: humanParticipantCount, participantCapacity: (room.teams || []).length },
      membership: membership ? { teamCode: membership.teamName, managerName: membership.managerName, userType: membership.userType } : null,
      teams: participants
    });
  } catch (_error) {
    return res.status(500).json({ success: false, message: 'Could not load this lobby.' });
  }
};

exports.fillAiBots = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || '').trim().toUpperCase();
    const before = await AuctionRoom.findOne({ roomCode: roomId }).select('teams aiAssignmentsLocked auctionStatus').lean();
    if (!before) return res.status(404).json({ success: false, message: 'Auction room not found.' });
    if (before.aiAssignmentsLocked || ['IN_PROGRESS', 'EXIT_PROCESSING', 'COMPLETED'].includes(before.auctionStatus)) {
      return res.status(409).json({ success: false, message: 'AI assignments are locked because the auction has started or ended.' });
    }
    const liveState = await AuctionState.findOne({ roomId }).select('auctionStarted').lean();
    if (liveState?.auctionStarted) return res.status(409).json({ success: false, message: 'AI assignments are locked because the auction has started.' });
    const vacantBefore = new Set((before.teams || []).filter(item => !item.userId).map(item => item.teamName));
    const filled = await AuctionRoom.findOneAndUpdate(
      buildAssignmentFilter(roomId),
      buildAssignmentPipeline(TEAM_STRATEGIES),
      { new: true }
    );

    if (!filled) {
      const room = await AuctionRoom.findOne({ roomCode: roomId }).lean();
      if (!room) return res.status(404).json({ success: false, message: 'Auction room not found.' });
      if (room.aiAssignmentsLocked || ['IN_PROGRESS', 'EXIT_PROCESSING', 'COMPLETED'].includes(room.auctionStatus)) {
        return res.status(409).json({ success: false, message: 'AI assignments are locked because the auction has started or ended.' });
      }
      return res.json({ success: true, assigned: [], alreadyFilled: true });
    }

    const assigned = (filled.teams || []).filter(item => item.userType === 'AI').map(item => ({ teamName: item.teamName, strategy: item.aiStrategy || TEAM_STRATEGIES[item.teamName] || 'CSK_BALANCED' }));
    const teamRecords = await Team.find({ roomId, teamName: { $in: assigned.map(item => item.teamName) } }).lean();
    const teamByName = new Map(teamRecords.map(team => [team.teamName, team]));
    const retentionStatus = getEdition(filled) === EDITIONS.IPL_2026_MINI || filled.retentionMode === 'OFFICIAL_2025' ? 'NOT_APPLICABLE' : 'PENDING';
    const operations = assigned.map(({ teamName, strategy }) => ({
      updateOne: {
        filter: { roomId, teamName },
        update: {
          $set: { assessment: assessFranchise({ team: teamByName.get(teamName), edition: getEdition(filled), strategy }) },
          $setOnInsert: { roomId, teamName, strategy, retentionStatus }
        },
        upsert: true
      }
    }));
    if (operations.length) await AIBotManager.bulkWrite(operations, { ordered: false });

    const io = req.app?.get('io');
    const publicAssignments = (filled.teams || []).map(item => ({ teamName: item.teamName, managerName: item.userId || '', isAI: item.userType === 'AI', isHost: item.userType === 'HOST' }));
    io?.to(roomId).emit('aiBotAssignmentsUpdated', { roomId, teams: publicAssignments });
    return res.json({ success: true, assigned: assigned.filter(item => vacantBefore.has(item.teamName)).map(item => item.teamName), total: assigned.filter(item => vacantBefore.has(item.teamName)).length, teams: publicAssignments });
  } catch (_error) {
    return res.status(500).json({ success: false, message: 'Could not assign AI managers.' });
  }
};
