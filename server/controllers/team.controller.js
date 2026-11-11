const Team = require("../models/Team");
const PlayerStats = require("../models/PlayerStats");
const CareerStats = require("../models/CareerStats");
const { officialProfile } = require("../services/playerProfile");
const { validateLineup } = require('../services/lineupService');
const { AUCTION_TEAM_SUMMARY_SELECT, toAuctionTeamSummary } = require('../services/auctionTeamSummary');

exports.createTeam = async (req, res) => {
  try {
    const team = await Team.create(req.body);
    res.status(201).json(team);
  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
};

// 🔥 MULTI-ROOM FIX: Filter teams by roomId from URL parameters
exports.getTeams = async (req, res) => {
  try {
    const { roomId } = req.params;
    const teams = await Team.find({ roomId: roomId }).select(AUCTION_TEAM_SUMMARY_SELECT).lean();
    res.json(teams.map(toAuctionTeamSummary));
  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
};

exports.getAuctionTeamSummary = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || '').trim().toUpperCase();
    const teams = await Team.find({ roomId })
      .select(AUCTION_TEAM_SUMMARY_SELECT)
      .lean();

    res.json(teams.map(toAuctionTeamSummary));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getTeam = async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);

    if (!team) {
      return res.status(404).json({
        message: "Team not found"
      });
    }

    res.json(team);
  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
};

exports.updatePurse = async (req, res) => {
  try {
    const { teamId } = req.params;
    const { amount } = req.body;

    const team = await Team.findById(teamId);

    if (!team) {
      return res.status(404).json({
        message: "Team not found"
      });
    }

    team.purse -= amount;
    await team.save();

    res.json(team);
  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
};

// 🔥 MULTI-ROOM FIX: Filter by BOTH teamName and roomId from URL parameters
exports.getTeamByName = async (req, res) => {
  try {
    const { teamName, roomId } = req.params;
    const team = await Team.findOne({
      teamName: teamName,
      roomId: roomId
    }).select("edition roomId teamName purse maxSquadSize squad retainedPlayers rtmCardsRemaining overseasCount indianCount playingXI wicketKeeper captain viceCaptain battingOrder bowlingOptions impactPlayer impactReplaces impactRules exitStatus squadStrength").lean();

    if (!team) {
      return res.status(404).json({
        message: "Team not found in this room"
      });
    }

    const names = (team.squad || []).map(player => player.playerName || player.name).filter(Boolean);
    const [legacy, career] = names.length ? await Promise.all([
      PlayerStats.find({ playerName: { $in: names } }).lean(),
      CareerStats.find({ playerName: { $in: names } }).lean()
    ]) : [[], []];
    const normalize = value => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const statsByName = new Map();
    for (const row of legacy) statsByName.set(normalize(row.playerName), { ...(statsByName.get(normalize(row.playerName)) || {}), ...row });
    for (const row of career) statsByName.set(normalize(row.playerName), { ...(statsByName.get(normalize(row.playerName)) || {}), ...row });
    team.squad = (team.squad || []).map(player => {
      const profile = officialProfile(player, team.edition || "2025-mega");
      return {
        ...player,
        ...(profile || {}),
        role: profile?.role || player.role,
        stats: statsByName.get(normalize(player.playerName || player.name)) || null
      };
    });
    res.json(team);
  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
};

exports.getLineup = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || '').trim().toUpperCase();
    const teamName = String(req.params.teamName || '').trim().toUpperCase();
    const team = await Team.findOne({ roomId, teamName }).lean();
    if (!team) return res.status(404).json({ success: false, message: 'Team not found in this room.' });
    return res.json({
      playingXI: team.playingXI || [], wicketKeeper: team.wicketKeeper || '', captain: team.captain || '',
      viceCaptain: team.viceCaptain || '', battingOrder: team.battingOrder || [],
      bowlingOptions: team.bowlingOptions || [], impactPlayer: team.impactPlayer || '',
      impactReplaces: team.impactReplaces || '',
      impactRules: team.impactRules || { maxOverseasPlayers: 4 }
    });
  } catch (_error) {
    return res.status(500).json({ success: false, message: 'Could not load the Playing XI.' });
  }
};

exports.saveLineup = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || '').trim().toUpperCase();
    const teamName = String(req.params.teamName || '').trim().toUpperCase();
    if (req.roomMembership?.teamName !== teamName) return res.status(403).json({ success: false, message: 'You can only update your selected team.' });
    const team = await Team.findOne({ roomId, teamName });
    if (!team) return res.status(404).json({ success: false, message: 'Team not found in this room.' });
    if (Number.isInteger(team.lockedLineupVersion)) return res.status(409).json({ success: false, message: 'The final XI is locked. Ask the host to reopen it.' });
    if (['EXITED', 'AUTO_COMPLETED', 'HOST_COMPLETED', 'EXIT_PENDING'].includes(team.exitStatus)) return res.status(409).json({ success: false, message: 'Use the franchise analyst to edit this team selection.' });
    const result = validateLineup(team, req.body);
    if (!result.valid) return res.status(400).json({ success: false, message: result.message });
    Object.assign(team, result.lineup);
    await team.save();
    req.app.get('io')?.to(roomId).emit('teamLineupUpdated', { roomId, teamName, lineup: result.lineup });
    return res.json({ success: true, lineup: result.lineup });
  } catch (_error) {
    return res.status(500).json({ success: false, message: 'Could not save the Playing XI.' });
  }
};
