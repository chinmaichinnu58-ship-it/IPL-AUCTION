const crypto = require('crypto');
const AuctionRoom = require('../models/AuctionRoom');

function createSessionToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function hashSessionToken(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}

async function isValidRoomSession(roomId, teamName, managerName, token) {
  if (!roomId || !teamName || !managerName || !token) return null;
  const room = await AuctionRoom.findOne({ roomCode: roomId }).lean();
  if (!room) return null;
  const supplied = Buffer.from(hashSessionToken(token));
  const membership = (room.teams || []).find(item => {
    if (
      String(item.teamName || "").trim().toUpperCase() !== String(teamName).trim().toUpperCase() ||
      String(item.userId || "").trim() !== String(managerName).trim() ||
      !item.sessionToken
    ) return false;
    const expected = Buffer.from(item.sessionToken);
    return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
  });
  return membership ? {
    userType: membership.userType,
    teamName: membership.teamName,
    managerName: membership.userId
  } : null;
}

async function findRoomSessionMembership(roomId, token) {
  if (!roomId || !token) return null;
  const room = await AuctionRoom.findOne({ roomCode: roomId }).lean();
  if (!room) return null;
  const supplied = Buffer.from(hashSessionToken(token));
  const membership = (room.teams || []).find(item => {
    if (!item.sessionToken) return false;
    const expected = Buffer.from(item.sessionToken);
    return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
  });
  return membership ? {
    userType: membership.userType,
    teamName: membership.teamName,
    managerName: membership.userId
  } : null;
}

function createRoomSessionMiddleware({ hostOnly = false, hostOrFallback = false } = {}) {
  return async (req, res, next) => {
    try {
      const roomId = String(req.params.roomId || req.body?.roomId || req.body?.roomCode || '').trim().toUpperCase();
      const teamName = String(req.get('x-team-name') || req.body?.teamName || '').trim().toUpperCase();
      const managerName = String(req.get('x-manager-name') || req.body?.managerName || '').trim();
      const token = String(req.get('x-session-token') || '');
      const membership = await isValidRoomSession(roomId, teamName, managerName, token);
      if (!membership || (hostOnly && membership.userType !== 'HOST')) {
        return res.status(403).json({ success: false, message: hostOnly ? 'Host authorization is required.' : 'A valid room session is required.' });
      }
      if (hostOrFallback && membership.userType !== 'HOST') {
        const canActAsFallback = req.app.get("canActAsAuctionFallback");
        const allowed = typeof canActAsFallback === "function"
          ? await canActAsFallback(roomId, membership.teamName)
          : false;
        if (!allowed) {
          return res.status(403).json({ success: false, message: "Only the host or the designated fallback franchise can resolve an expired auction player." });
        }
      }
      req.roomMembership = membership;
      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = { createSessionToken, hashSessionToken, isValidRoomSession, findRoomSessionMembership, createRoomSessionMiddleware };
