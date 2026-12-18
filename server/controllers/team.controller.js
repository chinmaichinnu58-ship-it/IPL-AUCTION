const Team = require("../models/Team");
const PlayerStats = require("../models/PlayerStats");
const CareerStats = require("../models/CareerStats");
const { officialProfile } = require("../services/playerProfile");
const { validateLineup } = require('../services/lineupService');
const { nationality } = require('../services/squadIdentity');
const { withRetainedProfiles } = require('../services/retainedPlayerProfile');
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
    }).select("edition roomId teamName purse maxSquadSize squad retainedPlayers retentionSelection retentionConfirmed seasonCaptain rtmCardsRemaining overseasCount indianCount playingXI wicketKeeper captain viceCaptain battingOrder bowlingOptions impactPlayer impactReplaces impactRules exitStatus squadStrength").lean();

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
    team.squad = withRetainedProfiles(team).map(player => {
      const profile = officialProfile(player, team.edition || "2025-mega");
      return {
        ...player,
        ...(profile || {}),
        country: player.country || profile?.country,
        isOverseas: nationality({ country: player.country || profile?.country, isOverseas: player.isOverseas }),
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
    if (team.lineupPlayerIds) return res.json(team.lineupPlayerIds);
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
    const squad = team.squad.map(player => player.toObject());
    const saved = await Team.findOneAndUpdate(
      { _id: team._id, squad, lockedLineupVersion: team.lockedLineupVersion, exitStatus: team.exitStatus },
      { $set: { ...result.lineup, lineupPlayerIds: result.playerIds } }, { new: true }
    );
    if (!saved) return res.status(409).json({ success: false, message: 'The squad changed. Refresh and select the lineup again.' });
    req.app.get('io')?.to(roomId).emit('teamLineupUpdated', { roomId, teamName, lineup: result.playerIds });
    return res.json({ success: true, lineup: result.playerIds });
  } catch (_error) {
    return res.status(500).json({ success: false, message: 'Could not save the Playing XI.' });
  }
};

exports.getSeasonCaptain = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || '').trim().toUpperCase();
    const teamName = String(req.params.teamName || '').trim().toUpperCase();
    const team = await Team.findOne({ roomId, teamName }).select('seasonCaptain seasonCaptainHistory').lean();
    if (!team) return res.status(404).json({ success: false, message: 'Team not found in this room.' });
    return res.json({ success: true, seasonCaptain: team.seasonCaptain || null, seasonCaptainHistory: team.seasonCaptainHistory || [] });
  } catch (_error) { return res.status(500).json({ success: false, message: 'Could not load the season captain.' }); }
};

exports.confirmSeasonCaptain = async (req, res) => {
  try {
    const roomId = String(req.params.roomId || req.body?.roomId || '').trim().toUpperCase();
    const teamName = String(req.params.teamName || req.body?.teamName || '').trim().toUpperCase();
    const playerName = String(req.body?.playerName || '').trim();
    const announce = req.body?.announce !== false;
    if (!roomId || !teamName) return res.status(400).json({ success: false, message: 'Team is required.' });
    if (req.roomMembership?.userType !== 'HOST' && req.roomMembership?.teamName !== teamName) return res.status(403).json({ success: false, message: 'You can only select captain for your own franchise.' });
    const room = await require('../models/AuctionRoom').findOne({ roomCode: roomId }).select('edition auctionType').lean();
    const team = await Team.findOne({ roomId, teamName }).lean();
    if (!room || !team || !team.retentionConfirmed) return res.status(409).json({ success: false, message: 'Captain selection opens after this franchise confirms retention.' });
    const normalized = value => String(value || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const seasonKey = team.edition || room.edition || room.auctionType || 'legacy';
    const existing = team.seasonCaptain?.seasonKey === seasonKey ? team.seasonCaptain : null;

    // An earlier implementation stored a confirmed captain without an explicit
    // announcement state. Treat that record as announced so a deployed room can
    // never replay its reveal or select a second captain accidentally.
    if (existing) {
      const existingAnnounced = existing.announcementStatus !== 'PENDING';
      if (playerName && normalized(existing.playerName) !== normalized(playerName)) {
        return res.status(409).json({ success: false, message: 'A season captain is already selected for this franchise.' });
      }
      if (!announce) return res.json({ success: true, captain: existing, pending: !existingAnnounced });
      if (existingAnnounced) return res.status(409).json({ success: false, message: 'This season captain has already been announced.' });

      const announcedCaptain = { ...existing, announcementStatus: 'ANNOUNCED', announcedAt: new Date(), announcedBy: req.roomMembership.managerName };
      const updated = await Team.findOneAndUpdate(
        { roomId, teamName, 'seasonCaptain.seasonKey': seasonKey, 'seasonCaptain.announcementStatus': 'PENDING' },
        { $set: { seasonCaptain: announcedCaptain } }, { new: true }
      ).lean();
      if (!updated) return res.status(409).json({ success: false, message: 'This captain announcement was already completed.' });
      req.app.get('io')?.to(roomId).emit('seasonCaptainConfirmed', { roomId, teamName, captain: announcedCaptain });
      return res.json({ success: true, captain: announcedCaptain, announced: true });
    }

    if (!playerName) return res.status(400).json({ success: false, message: 'A squad player is required.' });
    // Team.squad is the room-scoped ownership source. Auction purchases append
    // here and accepted trades exchange entries here, so it is the single safe
    // eligibility list for retained, bought, and traded-in players.
    const player = (team.squad || []).find(item => normalized(item.playerName || item.name) === normalized(playerName));
    if (!player) return res.status(400).json({ success: false, message: 'Only a player currently in this franchise squad can be season captain.' });
    const selectedAt = new Date();
    const captain = {
      seasonKey,
      playerName: player.playerName || player.name,
      playerId: String(player.playerId || ''),
      role: player.role || '',
      country: player.country || '',
      photoUrl: player.photoUrl || player.imageUrl || player.image || '',
      confirmedAt: selectedAt,
      confirmedBy: req.roomMembership.managerName,
      announcementStatus: announce ? 'ANNOUNCED' : 'PENDING',
      ...(announce ? { announcedAt: selectedAt, announcedBy: req.roomMembership.managerName } : {})
    };
    const updated = await Team.findOneAndUpdate(
      { roomId, teamName, $or: [{ seasonCaptain: null }, { 'seasonCaptain.seasonKey': { $ne: seasonKey } }] },
      { $set: { seasonCaptain: captain }, $push: { seasonCaptainHistory: captain } }, { new: true }
    ).lean();
    if (!updated) return res.status(409).json({ success: false, message: 'A season captain is already confirmed for this franchise.' });
    if (announce) req.app.get('io')?.to(roomId).emit('seasonCaptainConfirmed', { roomId, teamName, captain });
    return res.json({ success: true, captain, announced: announce });
  } catch (error) { return res.status(500).json({ success: false, message: error.message || 'Could not confirm the season captain.' }); }
};
