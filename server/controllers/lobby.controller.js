const AuctionRoom = require('../models/AuctionRoom');
const Team = require('../models/Team');
const TEAMS = require('../../shared/teams.json');
const { resolveEdition } = require('../services/auctionEdition');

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
        isHost: entry.userType === 'HOST',
        squadCount: team?.squad?.length || 0,
        purse: team?.purse || 0
      };
    });
    return res.json({
      success: true,
      room: { roomId, roomName: room.roomName, auctionType: room.auctionType, edition: resolveEdition(room), retentionMode: room.retentionMode, host: room.host, status: room.auctionStatus },
      teams: participants
    });
  } catch (_error) {
    return res.status(500).json({ success: false, message: 'Could not load this lobby.' });
  }
};
