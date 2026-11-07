const AuctionRoom = require('../models/AuctionRoom');
const Team = require('../models/Team');
const auctionPool = require('../data/career-stats/ipl_2025_auction_sets_574.json');
const squadData = require('../data/retention/ipl2024/completeSquads.json');
const officialRetentions = require('../retainedPlayers.json');
const { reconcilePlayerSets } = require('../services/playerReconciliation');

exports.getPlayerSets = async (req, res) => {
  try {
    const roomId = String(req.query.roomId || '').trim().toUpperCase();
    let customRetentions = [];
    if (roomId) {
      const room = await AuctionRoom.findOne({ roomCode: roomId }).lean();
      if (!room) return res.status(404).json({ success: false, message: 'Auction room not found.' });
      const teams = await Team.find({ roomId }).lean();
      customRetentions = teams.flatMap(team => (team.retentionSelection || []).map(player => ({ ...player, previousTeam: team.teamName })));
    }
    const sets = reconcilePlayerSets({
      auctionPlayers: auctionPool.players || [],
      previousSquads: squadData.teams || {},
      officialRetentions,
      customRetentions
    });
    const counts = Object.fromEntries(Object.entries(sets).filter(([, value]) => Array.isArray(value)).map(([key, value]) => [key, value.length]));
    return res.json({ success: true, source: auctionPool.sourceFile, counts, ...sets });
  } catch (_error) {
    return res.status(500).json({ success: false, message: 'Could not reconcile the supplied player datasets.' });
  }
};
