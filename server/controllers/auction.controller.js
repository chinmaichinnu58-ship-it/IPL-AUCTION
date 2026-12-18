const mongoose = require("mongoose");
const { assertResolutionFence, fencedResolutionWrite, withRoomResolutionLease } = require("../services/roomResolutionLease");
const Player = require("../models/Player");
const UnsoldPlayer = require("../models/UnsoldPlayer");
const AuctionState = require("../models/AuctionState");
const Team = require("../models/Team");
const AIBotManager = require("../models/AIBotManager");
const PlayerStats = require("../models/PlayerStats");
const CareerStats = require("../models/CareerStats");
const cr1CareerStatsData = require("../data/career-stats/retained_players.json");
const SoldPlayer = require("../models/SoldPlayer");
const AuctionRoom = require("../models/AuctionRoom");
const ReleasedPlayer = require("../models/ReleasedPlayer");
const retainedPlayers = require("../retainedPlayers.json");
const completeSquads = require("../retention/ipl2024/completeSquads.json");
const { processRetentions } = require("../retention/RetentionEngine");
const { RETENTION_RULES } = require("../retention/RetentionRules");
const { createSessionToken, hashSessionToken, isValidRoomSession, findRoomSessionMembership } = require("../services/sessionAuth");
const { auctionRecordFilter, catalogIdFor } = require("../services/auctionPlayerIdentity");
const { countHumanParticipants } = require("../services/roomParticipants");
const { validateAndPriceCustomRetentions } = require("../services/customRetention");
const { settleCustomRetention } = require("../services/retentionSettlement");
const { retentionPlayerId, nationality } = require("../services/squadIdentity");
const { retainedPlayerProfile } = require("../services/retainedPlayerProfile");
const { canonicalName } = require("../services/globalPlayerIdentity");
const { chooseBotRetentions } = require("../services/aiBotRetention");
const { assessFranchise } = require("../services/aiAuctionManager");
const { officialProfile } = require("../services/playerProfile");
const { parseDateOfBirth } = require("../services/dateOfBirth");
const {
  EDITIONS,
  MINI_STARTING_PURSE_CRORES,
  MINI_STARTING_PURSE_RUPEES,
  resolveEdition,
  get2026AuctionPlayers,
  get2026RetainedByTeam,
  salaryCroresToRupees
} = require("../services/auctionEdition");
const {
  checkRTMEligibility,
  executeRTMMatch,
  executeRTMDecline,
  getPreviousFranchise
} = require("../retention/RTMEngine");

const uncappedOfficialPlayers = new Set([
  "MS Dhoni",
  "Abhishek Porel",
  "Rahul Tewatia",
  "Shahrukh Khan",
  "Harshit Rana",
  "Ramandeep Singh",
  "Mohsin Khan",
  "Ayush Badoni",
  "Shashank Singh",
  "Prabhsimran Singh",
  "Yash Dayal",
  "Sandeep Sharma"
]);

async function getAuctionTimerSnapshot(roomId) {
  let query = AuctionState.findOne({ roomId });
  if (query && typeof query.select === 'function') query = query.select('deadlineAt timerStatus activePlayerId');
  if (query && typeof query.lean === 'function') query = query.lean();
  return query;
}

// Normalize names so punctuation, accents and spacing cannot cause a retained player
// to accidentally re-enter the auction pool.
function normalizePlayerName(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}


// CR1-only career data and photographs. Other auction sets continue using
// the existing MongoDB PlayerStats/CareerStats sources without modification.
const cr1CareerStatsByName = new Map(
  (cr1CareerStatsData.players || [])
    .filter(player => player && player.name)
    .map(player => [normalizePlayerName(player.name), player])
);

function getRetainedNameSet(auctionType = "mega") {
  // The 2026 mini-auction squad source in this archive is empty.
  // Never apply the 2025 mega-auction retentions to a mini auction.
  if (String(auctionType).toLowerCase() !== "mega") return new Set();
  return new Set(Object.values(retainedPlayers).flat()
    .map(player => normalizePlayerName(player.playerName || player.name))
    .filter(Boolean));
}

function removeRetainedPlayers(players, retainedNameSet) {
  return players.filter(player =>
    !retainedNameSet.has(canonicalName(player.name || player.playerName))
  );
}

function removeDuplicatePlayers(players) {
  const seen = new Set();

  return players.filter(player => {
    const name = canonicalName(player.name || player.playerName);

    // Ignore records without a usable name and keep only the first copy.
    if (!name || seen.has(name)) return false;

    seen.add(name);
    return true;
  });
}

// Global photo lookup map for all official and 2024 players
const playerPhotoMap = new Map();
if (completeSquads && completeSquads.teams) {
  Object.values(completeSquads.teams).flat().forEach(p => {
    if (p && p.name && p.photoUrl) {
      playerPhotoMap.set(normalizePlayerName(p.name), p.photoUrl);
    }
  });
}
playerPhotoMap.set("abhishek porel", "https://img1.hscicdn.com/image/upload/f_auto,t_h_100/lsci/db/PICTURES/CMS/393400/393462.2.png");
playerPhotoMap.set("matheesha pathirana", "https://img1.hscicdn.com/image/upload/f_auto,t_h_100/lsci/db/PICTURES/CMS/355400/355402.1.png");
playerPhotoMap.set("sai sudharsan", "https://img1.hscicdn.com/image/upload/f_auto,t_h_100/lsci/db/PICTURES/CMS/390600/390648.2.png");
playerPhotoMap.set("varun chakaravarthy", "https://img1.hscicdn.com/image/upload/f_auto,t_h_100/lsci/db/PICTURES/CMS/331100/331167.1.png");
playerPhotoMap.set("tilak verma", "https://img1.hscicdn.com/image/upload/f_auto,t_h_100/lsci/db/PICTURES/CMS/423400/423434.1.png");
playerPhotoMap.set("faf du plessis", "/player-headshots/faf-du-plessis.jpg");
playerPhotoMap.set("ross taylor", "/player-headshots/ross-taylor.jpg");

function getPlayerPhoto(name) {
  const norm = normalizePlayerName(name);
  if (playerPhotoMap.has(norm)) return playerPhotoMap.get(norm);
  const slug = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return slug ? `/player-headshots/${slug}.jpg` : "";
}

const roomStates = {};
const playerStatsByName = new Map();
let playerStatsCachePromise = null;

async function ensurePlayerStatsCache() {
  if (!playerStatsCachePromise) {
    playerStatsCachePromise = Promise.all([PlayerStats.find().lean(), CareerStats.find().lean()])
      .then(([legacyRows, careerRows]) => {
        const merged = new Map();
        for (const row of legacyRows) {
          const key = normalizePlayerName(row.playerName);
          if (key) merged.set(key, { ...(merged.get(key) || {}), ...row });
        }
        for (const row of careerRows) {
          const key = normalizePlayerName(row.playerName);
          if (key) merged.set(key, { ...(merged.get(key) || {}), careerStats: row });
        }
        for (const [key, row] of merged) playerStatsByName.set(key, row);
      })
      .catch(error => {
        playerStatsCachePromise = null;
        console.warn("Player statistics cache could not be loaded:", error.message);
      });
  }
  await playerStatsCachePromise;
}

function shuffleArray(array) {
  const result = [...array];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

function generateRoomId() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function getActiveIndex(room) {
  return room.acceleratedMode
    ? room.unsoldCurrentIndex
    : room.currentIndex;
}

function getActivePlayer(room) {
  return room.players[getActiveIndex(room)];
}

function formatActivePlayer(player) {
  if (!player) return null;
  const obj = player.toObject ? player.toObject() : (player._doc ? { ...player._doc } : { ...player });
  const is2026Catalog = obj.edition === EDITIONS.IPL_2026_MINI || (obj.serialNumber != null && Number.isFinite(Number(obj.serialNumber)));
  const normalizedProfile = officialProfile(obj, is2026Catalog ? EDITIONS.IPL_2026_MINI : EDITIONS.IPL_2025_MEGA);
  if (normalizedProfile) Object.assign(obj, normalizedProfile);
  if (!is2026Catalog) {
    const prev = getPreviousFranchise(obj);
    obj.previousFranchise = prev?.previousFranchise || null;
  } else {
    obj.previousFranchise = null;
  }
  const stats = playerStatsByName.get(normalizePlayerName(obj.name || obj.playerName));
  if (stats) {
    obj.stats = { ...stats };
    if (stats.careerStats) obj.careerStats = { ...stats.careerStats };
  }

  // Apply the dedicated JSON only to CR1. This also covers CR1 players that
  // were already saved in MongoDB before the JSON file was added.
  const setCode = is2026Catalog ? "" : String(obj.setName || "").split(":")[0].trim().toUpperCase();
  if (setCode === "CR1") {
    const cr1Record = cr1CareerStatsByName.get(
      normalizePlayerName(obj.name || obj.playerName)
    );

    if (cr1Record) {
      const existingStats = obj.stats || {};
      obj.stats = {
        ...existingStats,
        matches: cr1Record.matches ?? existingStats.matches,
        runs: cr1Record.runs ?? existingStats.runs,
        average: cr1Record.battingAvg ?? existingStats.average,
        strikeRate: cr1Record.strikeRate ?? existingStats.strikeRate,
        wickets: cr1Record.wickets ?? existingStats.wickets,
        economy: cr1Record.economy ?? existingStats.economy
      };

      // Keep both property names supported by the frontend photo resolver.
      obj.photoUrl = cr1Record.imageUrl || obj.photoUrl || "";
      obj.imageUrl = cr1Record.imageUrl || obj.imageUrl || "";
    }
  }

  return obj;
}

async function loadPlayers(rawRoomId) {
  const roomId = String(rawRoomId || "").trim().toUpperCase();
  const auctionRoom = await AuctionRoom.findOne({ roomCode: roomId });

if (!auctionRoom) {
  throw new Error("Auction room not found.");
}

if (
  auctionRoom.auctionType === "mega" &&
  !auctionRoom.retentionFinalized
) {
  throw new Error("Retention must be finalized before loading the mega auction.");
}
  let state = await AuctionState.findOne({ roomId });

  if (!state) {
    state = await AuctionState.create({ roomId });
  }

  if (!roomStates[roomId]) {
    roomStates[roomId] = {
      players: [],
      currentIndex: state.currentIndex || 0,
      unsoldCurrentIndex: state.unsoldCurrentIndex || 0,
      acceleratedMode: state.acceleratedMode || false,
      claimedTeams: [],
      timeLeft: 6,
      timerLimit: [5, 6, 10].includes(Number(state.timerLimit)) ? Number(state.timerLimit) : 6,
      nextTimerLimit: [5, 6, 10].includes(Number(state.nextTimerLimit)) ? Number(state.nextTimerLimit) : ([5, 6, 10].includes(Number(state.timerLimit)) ? Number(state.timerLimit) : 6),
      isPaused: state.isPaused || false,
      currentBid: 0,
      leadingTeam: "None",
      connectedManagers: [],
      auctionStarted: state.auctionStarted || false,
      auctionType: state.auctionType || "mega",
      soldCount: Number(state.soldCount || 0),
      unsoldCount: Number(state.unsoldCount || 0),
      rtmState: state.rtmState || null
    };
  }

  const room = roomStates[roomId];
  const edition = resolveEdition(auctionRoom);
  room.edition = edition;

  room.currentIndex = state.currentIndex || 0;
  room.unsoldCurrentIndex = state.unsoldCurrentIndex || 0;
  room.acceleratedMode = state.acceleratedMode || false;
  room.isPaused = state.isPaused || false;
  room.auctionStarted = state.auctionStarted || false;
  room.auctionType = state.auctionType || room.auctionType || "mega";
  room.timerLimit = [5, 6, 10].includes(Number(state.timerLimit)) ? Number(state.timerLimit) : 6;
  room.nextTimerLimit = [5, 6, 10].includes(Number(state.nextTimerLimit)) ? Number(state.nextTimerLimit) : room.timerLimit;
  room.timeLeft = Math.min(Number(room.timeLeft || room.timerLimit), room.timerLimit);
  room.soldCount = await SoldPlayer.countDocuments({ roomId });
  room.unsoldCount = await UnsoldPlayer.countDocuments({ roomId, recalled: { $ne: true } });
  await AuctionState.updateOne({ roomId }, { $set: { soldCount: room.soldCount, unsoldCount: room.unsoldCount } });

  await ensurePlayerStatsCache();
  if (room.players.length > 0) return;

  if (room.acceleratedMode) {
    const ids = state.unsoldPlayerIds || [];

    let unsoldPlayers;

    if (ids.length > 0) {
      const docs = await UnsoldPlayer.find({
        _id: { $in: ids },
        roomId,
        recalled: { $ne: true }
      });

      const byId = new Map(docs.map(p => [String(p._id), p]));
      unsoldPlayers = ids.map(id => byId.get(String(id))).filter(Boolean);
    } else {
      unsoldPlayers = await UnsoldPlayer.find({ roomId, recalled: { $ne: true } });
    }

    room.players = edition === EDITIONS.IPL_2026_MINI
      ? unsoldPlayers.map(player => player.catalogSnapshot
        ? { ...player.catalogSnapshot, _id: player._id, recalled: player.recalled }
        : player)
      : unsoldPlayers;
    return;
  }

  if (edition === EDITIONS.IPL_2026_MINI) {
    const catalog = get2026AuctionPlayers();
    const bySerial = new Map(catalog.map(player => [player.serialNumber, player]));
    const savedSerials = Array.isArray(state.catalogQueue) ? state.catalogQueue.map(Number) : [];
    const orderedSerials = savedSerials.length ? savedSerials : catalog.map(player => player.serialNumber);
    room.players = orderedSerials.map(serial => bySerial.get(serial)).filter(Boolean);
    if (!room.players.length) throw new Error("The saved 2026 player queue could not be loaded.");
    if (!savedSerials.length) {
      await AuctionState.updateOne({ roomId }, { $set: { catalogQueue: orderedSerials } });
    }
    return;
  }

  const retentionTeams = await Team.find({ roomId });
  // Use reviewed canonical aliases for identity matching, while preserving the
  // original player names everywhere they are displayed or stored.
  const retainedNameSet = new Set(
    retentionTeams.flatMap(team =>
      (team.retentionSelection || []).map(player =>
        canonicalName(player.playerName)
      )
    ).filter(Boolean)
  );

  // If mega auction: identify any officially retained players who were released in this room.
  // In custom retention mode, released players who are absent from the 574 dataset enter the auction in Set CR1!
  if (auctionRoom.auctionType === "mega") {
    // Load existing released names once. Normalized matching prevents duplicate
    // records caused by casing, punctuation, or spacing differences.
    const existingReleasedDocs = await ReleasedPlayer.find({ roomId })
      .select("name auctionNumber")
      .lean();

    const existingReleasedNames = new Set(
      existingReleasedDocs
        .map(player => canonicalName(player.name))
        .filter(Boolean)
    );

    const highestReleaseNumber = existingReleasedDocs.reduce(
      (highest, player) => Math.max(highest, Number(player.auctionNumber) || 0),
      0
    );
    let releaseIdx = highestReleaseNumber + 1;

    for (const [teamCode, list] of Object.entries(retainedPlayers)) {
      for (const officialPlayer of list) {
        const norm = canonicalName(officialPlayer.playerName);

        if (!norm || retainedNameSet.has(norm) || existingReleasedNames.has(norm)) {
          continue;
        }

        const isUncapped = uncappedOfficialPlayers.has(officialPlayer.playerName);

        await ReleasedPlayer.create({
          roomId,
          name: officialPlayer.playerName,
          country: officialPlayer.country || "India",
          role: officialPlayer.role || "BATTER",
          basePrice: isUncapped ? 40 : 200,
          photoUrl: getPlayerPhoto(officialPlayer.playerName),
          setName: "CR1",
          setNumber: 0,
          auctionNumber: releaseIdx++,
          cappedStatus: isUncapped ? "Uncapped" : "Capped",
          previousFranchise: teamCode,
          isCustomReleased: true
        });

        // Prevent the same player appearing again in another franchise list
        // during this same loadPlayers execution.
        existingReleasedNames.add(norm);
      }
    }
  }

  if (state.playerQueue && state.playerQueue.length > 0) {
    const [docs, releasedDocs] = await Promise.all([
      Player.find({ _id: { $in: state.playerQueue } }),
      ReleasedPlayer.find({ _id: { $in: state.playerQueue } })
    ]);

    const byId = new Map([
      ...docs.map(p => [String(p._id), p]),
      ...releasedDocs.map(p => [String(p._id), p])
    ]);

    const seenQueueNames = new Set();
    const cleanedQueue = [];
    let removedBeforeCurrentIndex = 0;
    const savedCurrentIndex = Number(state.currentIndex || 0);

    // Repair old saved queues too: skip missing, retained, unnamed and duplicate
    // player entries while keeping the first occurrence and its original order.
    state.playerQueue.forEach((id, index) => {
      const player = byId.get(String(id));
      const normalizedName = canonicalName(player?.name || player?.playerName);

      const shouldRemove =
        !player ||
        !normalizedName ||
        retainedNameSet.has(normalizedName) ||
        seenQueueNames.has(normalizedName);

      if (shouldRemove) {
        if (index < savedCurrentIndex) removedBeforeCurrentIndex++;
        return;
      }

      seenQueueNames.add(normalizedName);
      cleanedQueue.push(player);
    });

    room.players = cleanedQueue;
    room.currentIndex = Math.max(0, savedCurrentIndex - removedBeforeCurrentIndex);

    // Repair saved queues from older rooms and keep the current index aligned.
    if (room.players.length !== state.playerQueue.length ||
        room.currentIndex !== (state.currentIndex || 0)) {
      await AuctionState.updateOne(
        { roomId },
        { $set: {
          playerQueue: room.players.map(player => player._id),
          currentIndex: room.currentIndex
        } }
      );
    }
  } else {
    // Diagnostic: confirm the exact MongoDB database and collection used
    // by the auction player loader. This does not modify auction data.
    console.log("[AUCTION PLAYER DIAGNOSTIC]", {
      roomId,
      database: Player.db.name,
      collection: Player.collection.name,
      connectionState: Player.db.readyState,
      host: Player.db.host
    });

    const [docs, releasedDocs] = await Promise.all([
      Player.find(),
      ReleasedPlayer.find({ roomId })
    ]);

    console.log("[AUCTION PLAYER DIAGNOSTIC] Player.find() result:", {
      roomId,
      count: docs.length,
      customReleasedCount: releasedDocs.length
    });

    if (docs.length === 0 && releasedDocs.length === 0) {
      throw new Error("No players found in the database.");
    }

    const auctionableDocs = removeRetainedPlayers(docs, retainedNameSet);
    const auctionableReleased = removeDuplicatePlayers(
  removeRetainedPlayers(releasedDocs, retainedNameSet)
);

    if (auctionableDocs.length === 0 && auctionableReleased.length === 0) {
      throw new Error("No auctionable players found after excluding retained players.");
    }

    const grouped = {};

    // Group 0: Custom Retention Released Players (set before M1!)
    if (auctionableReleased.length > 0) {
      grouped[0] = auctionableReleased;
    }

    for (const player of auctionableDocs) {
      const setNumber = player.setNumber ?? 1;

      if (!grouped[setNumber]) grouped[setNumber] = [];
      grouped[setNumber].push(player);
    }

    const setNumbers = Object.keys(grouped)
      .map(Number)
      .sort((a, b) => a - b);

    room.players = [];

    for (const setNumber of setNumbers) {
      room.players.push(...shuffleArray(grouped[setNumber]));
    }

    await AuctionState.updateOne(
      { roomId },
      {
        $set: {
          playerQueue: room.players.map(p => p._id)
        }
      }
    );
  }

  if (room.players.length === 0) {
    throw new Error("The saved player queue could not be loaded.");
  }
}

async function saveState(roomId) {
  const room = roomStates[roomId];

  if (!room) {
    throw new Error("Room state not initialized.");
  }

  const update = {
    currentIndex: room.currentIndex,
    unsoldCurrentIndex: room.unsoldCurrentIndex,
    acceleratedMode: room.acceleratedMode,
    auctionStarted: room.auctionStarted,
    auctionType: room.auctionType || "mega",
    isPaused: room.isPaused
  };

  // Preserve the original main-auction queue when in the
  // accelerated unsold-player round.
  if (!room.acceleratedMode) {
    if (room.edition === EDITIONS.IPL_2026_MINI) {
      update.catalogQueue = room.players.map(p => p.serialNumber);
    } else {
      update.playerQueue = room.players.map(p => p._id);
    }
  }

  await fencedResolutionWrite(session => AuctionState.findOneAndUpdate(
    { roomId },
    { $set: update },
    { upsert: true, new: true, ...(session ? { session } : {}) }
  ));
}

async function getUnsoldQueue(roomId) {
  const state = await AuctionState.findOne({ roomId });

  if (state?.unsoldPlayerIds?.length) {
    const docs = await UnsoldPlayer.find({
      _id: { $in: state.unsoldPlayerIds },
      roomId,
      recalled: { $ne: true }
    });

    const byId = new Map(docs.map(p => [String(p._id), p]));

    return state.unsoldPlayerIds
      .map(id => byId.get(String(id)))
      .filter(Boolean);
  }

  return UnsoldPlayer.find({ roomId, recalled: { $ne: true } });
}

async function advancePlayer(roomId) {
  const room = roomStates[roomId];

  if (room.acceleratedMode) {
    room.unsoldCurrentIndex++;
  } else {
    room.currentIndex++;
  }

  await saveState(roomId);
}

async function activateUnsoldRound(roomId) {
  const room = roomStates[roomId];

  const unsoldPlayers = await getUnsoldQueue(roomId);

  if (unsoldPlayers.length === 0) {
    return false;
  }

  room.players = room.edition === EDITIONS.IPL_2026_MINI
    ? unsoldPlayers.map(player => player.catalogSnapshot
      ? {
          ...player.catalogSnapshot,
          _id: player._id,
          recalled: player.recalled,
          dateOfBirth: parseDateOfBirth(player.catalogSnapshot.dateOfBirth, { sourceFormat: "DMY" })
        }
      : player)
    : unsoldPlayers;
  room.acceleratedMode = true;
  room.unsoldCurrentIndex = 0;

  await saveState(roomId);
  return true;
}

exports.getCurrentPlayer = async (req, res) => {
  try {
    const { roomId } = req.params;

    if (!roomId) {
      return res.status(400).json({ message: "Room ID is required." });
    }

    try {
      await loadPlayers(roomId);
    } catch (loadErr) {
      if (/not found/i.test(loadErr.message)) {
        return res.status(404).json({ message: loadErr.message });
      }
      throw loadErr;
    }

    const room = roomStates[roomId];

    if (getActiveIndex(room) >= room.players.length) {
      return res.status(404).json({ message: "Auction Completed. The host must open unsold completion or finish the auction." });
    }

    const rawPlayer = getActivePlayer(room);

    if (!rawPlayer) {
      return res.status(404).json({ message: "Auction Completed" });
    }

    const currentPlayer = formatActivePlayer(rawPlayer);
    const prevFranchise = room.edition === EDITIONS.IPL_2026_MINI
      ? null
      : getPreviousFranchise(currentPlayer);

    return res.json({
      ...currentPlayer,
      previousFranchise: prevFranchise?.previousFranchise || null,
      rtmState: room.rtmState || null,
      stats: currentPlayer.stats || {},
      careerStats: currentPlayer.careerStats || null
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

exports.getAuctionCounts = async (req, res) => {
  try {
    const { roomId } = req.params;
    if (!roomId) return res.status(400).json({ message: "Room ID is required." });
    const [soldCount, unsoldCount, auctionState] = await Promise.all([
      SoldPlayer.countDocuments({ roomId }),
      UnsoldPlayer.countDocuments({ roomId, recalled: { $ne: true } }),
      AuctionState.findOne({ roomId }).select("timerLimit nextTimerLimit")
    ]);
    const activeTimerLimit = [5, 6, 10].includes(Number(auctionState?.timerLimit)) ? Number(auctionState.timerLimit) : 6;
    const timerLimit = [5, 6, 10].includes(Number(auctionState?.nextTimerLimit)) ? Number(auctionState.nextTimerLimit) : activeTimerLimit;
    if (roomStates[roomId]) {
      roomStates[roomId].soldCount = soldCount;
      roomStates[roomId].unsoldCount = unsoldCount;
      roomStates[roomId].timerLimit = activeTimerLimit;
      roomStates[roomId].nextTimerLimit = timerLimit;
    }
    await AuctionState.updateOne({ roomId }, { $set: { soldCount, unsoldCount } }, { upsert: true });
    return res.json({ soldCount, unsoldCount, timerLimit, activeTimerLimit });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

exports.getCurrentSet = async (req, res) => {
  try {
    const { roomId } = req.params;

    try {
      await loadPlayers(roomId);
    } catch (loadErr) {
      if (/not found/i.test(loadErr.message)) {
        return res.status(404).json({ message: loadErr.message });
      }
      throw loadErr;
    }

    const room = roomStates[roomId];
    const player = getActivePlayer(room);

    return res.json({ setName: player?.setName });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

exports.nextSet = async (req, res) => {
  try {
    const { roomId } = req.body;

    if (!roomId) {
      return res.status(400).json({ message: "Room ID is required." });
    }

    try {
      await loadPlayers(roomId);
    } catch (loadErr) {
      if (/not found/i.test(loadErr.message)) {
        return res.status(404).json({ message: loadErr.message });
      }
      throw loadErr;
    }

    const room = roomStates[roomId];

    if (room.acceleratedMode) {
      return res.status(400).json({
        message: "Set skipping is unavailable in the accelerated round."
      });
    }

    const currentSet = getActivePlayer(room)?.setNumber;

    if (currentSet === undefined) {
      return res.status(404).json({ message: "No more sets." });
    }

    while (
      room.currentIndex < room.players.length &&
      room.players[room.currentIndex]?.setNumber === currentSet
    ) {
      room.currentIndex++;
    }

    await saveState(roomId);

    if (room.currentIndex >= room.players.length) {
      return res.status(404).json({ message: "No more sets" });
    }

    return res.json({
      setName: room.players[room.currentIndex]?.setName
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

  
exports.startNewAuction = async (req, res) => {
  let roomId;

  try {
    const { hostTeam, managerName } = req.body;
    const roomName = String(req.body.roomName || '').trim().slice(0, 48);
    const configuredTimer = [5, 6, 10].includes(Number(req.body.timerLimit)) ? Number(req.body.timerLimit) : 6;
    const allowCashTrades = Boolean(req.body.allowCashTrades);

    const requestedEdition = String(req.body.edition || "").trim().toLowerCase();
    const edition = requestedEdition === EDITIONS.IPL_2026_MINI
      ? EDITIONS.IPL_2026_MINI
      : requestedEdition === EDITIONS.IPL_2025_MEGA
        ? EDITIONS.IPL_2025_MEGA
        : (String(req.body.auctionType || "mega").toLowerCase() === "mini" ? "legacy-mini" : EDITIONS.IPL_2025_MEGA);
    if (requestedEdition && ![EDITIONS.IPL_2025_MEGA, EDITIONS.IPL_2026_MINI].includes(requestedEdition)) {
      return res.status(400).json({ success: false, message: "Invalid auction edition." });
    }
    const auctionType = edition === EDITIONS.IPL_2026_MINI || edition === "legacy-mini" ? "mini" : "mega";
    const miniPursePolicy = String(req.body.miniPursePolicy || "").trim();
    if (edition === EDITIONS.IPL_2026_MINI && miniPursePolicy !== "125cr-minus-retained") {
      return res.status(409).json({
        success: false,
        message: "IPL 2026 room creation requires the approved ₹125 Cr purse with franchise retained salaries deducted."
      });
    }

    const retentionMode =
      auctionType === "mega"
        ? (req.body.retentionMode || "OFFICIAL_2025")
        : null;

    roomId = generateRoomId();

    while (await AuctionState.exists({ roomId }) || await AuctionRoom.exists({ roomCode: roomId })) {
      roomId = generateRoomId();
    }

    const franchiseNames = [
      "RCB", "MI", "CSK", "KKR", "GT",
      "RR", "SRH", "LSG", "PBKS", "DC"
    ];

    if (!franchiseNames.includes(hostTeam)) {
      return res.status(400).json({
        success: false,
        message: "Invalid host franchise."
      });
    }

    const hostSessionToken = createSessionToken();

    roomStates[roomId] = {
      players: [],
      currentIndex: 0,
      unsoldCurrentIndex: 0,
      acceleratedMode: false,
      claimedTeams: [hostTeam],
      timeLeft: configuredTimer,
      timerLimit: configuredTimer,
      nextTimerLimit: configuredTimer,
      isPaused: false,
      currentBid: 0,
      leadingTeam: "None",
      connectedManagers: [],
      auctionStarted: false,
      auctionType,
      edition,
      rtmState: null
    };

    await AuctionState.create({
      roomId,
      currentIndex: 0,
      unsoldCurrentIndex: 0,
      auctionStarted: false,
      auctionType,
      soldCount: 0,
      unsoldCount: 0,
      isPaused: false,
      acceleratedMode: false,
      timeLeft: configuredTimer,
      timerLimit: configuredTimer,
      nextTimerLimit: configuredTimer,
      rtmState: null,
      playerQueue: [],
      unsoldPlayerIds: []
    });

    await AuctionRoom.create({
      roomCode: roomId,
      roomName: roomName || `IPL ${auctionType.toUpperCase()} Auction`,
      auctionType,
      ...(edition !== "legacy-mini" ? { edition } : {}),
      ...(edition === EDITIONS.IPL_2026_MINI ? { miniPursePolicy } : {}),
      host: managerName,
      teams: franchiseNames.map(teamName => ({
        teamName,
        userType: teamName === hostTeam ? "HOST" : "MANAGER",
        userId: teamName === hostTeam ? managerName : "",
        sessionToken: teamName === hostTeam ? hashSessionToken(hostSessionToken) : ""
      })),
      retentionMode,
      retentionStatus: edition === EDITIONS.IPL_2026_MINI || retentionMode === "OFFICIAL_2025" ? "FINALIZED" : "NOT_STARTED",
      retentionFinalized: edition === EDITIONS.IPL_2026_MINI || retentionMode === "OFFICIAL_2025",
      tradeWindowOpen: true,
      allowCashTrades
    });

    
    const uncappedOfficialPlayers = new Set([
      "MS Dhoni",
      "Abhishek Porel",
      "Rahul Tewatia",
      "Shahrukh Khan",
      "Harshit Rana",
      "Ramandeep Singh",
      "Mohsin Khan",
      "Ayush Badoni",
      "Shashank Singh",
      "Prabhsimran Singh",
      "Yash Dayal",
      "Sandeep Sharma"
    ]);

    for (const teamName of franchiseNames) {
      if (edition === EDITIONS.IPL_2026_MINI) {
        const officialRetained = get2026RetainedByTeam()[teamName] || [];
        const retainedCost = officialRetained.reduce((sum, player) => sum + salaryCroresToRupees(player.salaryCrores), 0);
        const startingPurse = MINI_STARTING_PURSE_RUPEES;
        const purse = startingPurse - retainedCost;
        const retainedNames = officialRetained.map(player => player.name);
        const classified = officialRetained.map(retainedPlayerProfile);
        await Team.create({
          roomId,
          teamName,
          edition,
          purse,
          squad: officialRetained.map(player => ({
            playerId: retentionPlayerId(player.name),
            playerName: player.name,
            role: player.type,
            ...retainedPlayerProfile(player),
            price: salaryCroresToRupees(player.salaryCrores)
          })),
          retainedPlayers: retainedNames,
          retentionSelection: officialRetained.map((player, index) => ({
            playerId: retentionPlayerId(player.name),
            playerName: player.name,
            role: player.type,
            country: classified[index].country,
            salaryCrores: player.salaryCrores,
            retentionOrder: index + 1
          })),
          retentionConfirmed: true,
          retentionConfirmedAt: new Date(),
          retentionCost: retainedCost,
          indianCount: classified.filter(p => nationality(p) === false).length,
          overseasCount: classified.filter(p => nationality(p) === true).length,
          rtmCardsRemaining: 0
        });
        continue;
      }

      const officialPlayers =
        auctionType === "mega" && retentionMode === "OFFICIAL_2025"
          ? (retainedPlayers[teamName] || [])
          : [];

      const enginePlayers = officialPlayers.map(player => ({
        name: player.playerName,
        country: player.country,
        cappedStatus: uncappedOfficialPlayers.has(player.playerName)
          ? "Uncapped"
          : "Capped"
      }));

      const result = processRetentions(enginePlayers);

      if (!result.success) {
        throw new Error(
          `Official retention validation failed for ${teamName}: ${result.message}`
        );
      }

      let cappedIndex = 0;

      const retentionSelection = officialPlayers.map((player, index) => {
        const cappedStatus = enginePlayers[index].cappedStatus;

        const simulatorPrice = cappedStatus === "Capped"
          ? RETENTION_RULES.CAPPED_SLABS[cappedIndex++]
          : RETENTION_RULES.UNCAPPED_INDIAN_PRICE;

        const photoUrl = getPlayerPhoto(player.playerName);

        return {
          playerId: retentionPlayerId(player.playerName),
          playerName: player.playerName,
          country: player.country,
          role: player.role,
          cappedStatus,
          photoUrl,
          historicalRetentionPrice: player.price,
          simulatorRetentionPrice: simulatorPrice,
          retentionOrder: index + 1
        };
      });

      const selectedNames = officialPlayers.map(
        player => player.playerName
      );

      const indianCount = officialPlayers.filter(
        player => player.country === "India"
      ).length;

      await Team.create({
        roomId,
        teamName,
        ...(edition !== "legacy-mini" ? { edition } : {}),
        purse: result.budget.remainingPurse,
        squad: officialPlayers.map((player, idx) => ({
          playerId: retentionPlayerId(player.playerName),
          playerName: player.playerName,
          role: player.role,
          country: player.country,
          price: retentionSelection[idx]?.simulatorRetentionPrice || player.price,
          photoUrl: retentionSelection[idx]?.photoUrl || getPlayerPhoto(player.playerName)
        })),
        retainedPlayers: selectedNames,
        retentionSelection,
        retentionConfirmed: retentionMode === "OFFICIAL_2025",
        retentionConfirmedAt: retentionMode === "OFFICIAL_2025" ? new Date() : null,
        retentionCost: result.budget.totalDeduction,
        rtmCardsRemaining: result.budget.remainingRtmCards,
        indianCount,
        overseasCount: officialPlayers.length - indianCount
      });
    }


    // Mini auctions continue using the existing immediate loading flow.
    if (auctionType === "mini") {
      try {
      await loadPlayers(roomId);
    } catch (loadErr) {
      if (/not found/i.test(loadErr.message)) {
        return res.status(404).json({ message: loadErr.message });
      }
      throw loadErr;
    }
    }

    return res.json({
      success: true,
      roomId,
      sessionToken: hostSessionToken,
      roomName: roomName || `IPL ${auctionType.toUpperCase()} Auction`,
      ...(edition !== "legacy-mini" ? { edition } : {}),
      timerLimit: configuredTimer,
      allowCashTrades,
      retentionMode,
      message: `New Auction Room ${roomId} created successfully!`
    });

  } catch (error) {
    if (roomId) {
      delete roomStates[roomId];
    }

    console.error("START AUCTION ERROR:", error);

    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};


exports.markSold = async (req, res) => {
  let claimContext = null;
  try {
    const { teamName, amount, roomId, playerId } = req.body;

    if (!roomId || !teamName) {
      return res.status(400).json({
        message: "Room ID and team name are required."
      });
    }

    const bidValue = Number(amount);

    if (!Number.isFinite(bidValue) || bidValue <= 0) {
      return res.status(400).json({
        message: "Sale amount must be greater than zero."
      });
    }

    try {
      await loadPlayers(roomId);
    } catch (loadErr) {
      if (/not found/i.test(loadErr.message)) {
        return res.status(404).json({ message: loadErr.message });
      }
      throw loadErr;
    }

    const room = roomStates[roomId];
    const currentPlayer = getActivePlayer(room);

    if (!currentPlayer) {
      return res.status(400).json({
        message: "Auction is already complete."
      });
    }
    const playerProfile = officialProfile(currentPlayer, room.edition || EDITIONS.IPL_2025_MEGA) || currentPlayer;
    if (playerId && String(currentPlayer._id || currentPlayer.id || "") !== String(playerId)) {
      return res.status(409).json({ message: "This auction action is stale. The current player has changed." });
    }

    // STRICT INTEGRITY CHECK: Player CANNOT be sold without an active accepted bid
    if (!room || !room.currentBid || room.currentBid <= 0 || !room.leadingTeam || room.leadingTeam === "None") {
      return res.status(400).json({
        message: "Cannot mark player sold without an active accepted bid. Player must be marked unsold."
      });
    }

    if (String(room.leadingTeam).trim().toUpperCase() !== String(teamName).trim().toUpperCase()) {
      return res.status(400).json({
        message: `Sale franchise mismatch: Expected ${room.leadingTeam}, got ${teamName}.`
      });
    }

    if (Number(room.currentBid) !== bidValue) {
      return res.status(400).json({
        message: `Sale amount mismatch: Current bid is ₹${room.currentBid}, requested ₹${bidValue}.`
      });
    }

    if (room.rtmState && room.rtmState.active) {
      return res.status(409).json({ message: "RTM decision is currently pending for this player." });
    }

    const saleTimerState = await getAuctionTimerSnapshot(roomId);
    if (saleTimerState?.deadlineAt && new Date(saleTimerState.deadlineAt).getTime() > Date.now()) {
      return res.status(409).json({ message: "The bidding window is still open." });
    }
    if (saleTimerState?.timerStatus && saleTimerState.timerStatus !== 'EXPIRING') {
      return res.status(409).json({ message: "The server has not finalized this player's timer expiry." });
    }

    const saleFilter = auctionRecordFilter({ roomId, player: currentPlayer, nameField: "playerName" });
    const existingSale = await SoldPlayer.findOne(saleFilter);

    if (existingSale) {
      const persistedState = await AuctionState.findOne({ roomId }).lean();
      const activeId = String(currentPlayer._id || currentPlayer.id || "");
      const persistedActiveId = String(persistedState?.activePlayerId || "");
      if (
        persistedActiveId === activeId &&
        ["EXPIRING", "RESOLVING"].includes(String(persistedState?.timerStatus || "")) &&
        String(existingSale.teamName || "").toUpperCase() === String(teamName).trim().toUpperCase() &&
        Number(existingSale.soldPrice) === bidValue
      ) {
        // The sale transaction committed but the queue transition did not.
        // Reconcile the queue without charging the franchise a second time.
        await advancePlayer(roomId);
        room.currentBid = 0;
        room.leadingTeam = "None";
        room.rtmState = null;
        room.soldCount = await SoldPlayer.countDocuments({ roomId });
        room.unsoldCount = await UnsoldPlayer.countDocuments({ roomId, recalled: { $ne: true } });
        const recoveredNextPlayer = formatActivePlayer(getActivePlayer(room)) || null;
        await req.app?.get("publishAuctionAdvance")?.(roomId, {
          nextPlayer: recoveredNextPlayer,
          playerId: activeId,
          isSold: true,
          winningTeam: teamName,
          result: { playerId: activeId, player: currentPlayer.name, status: "SOLD", team: existingSale.teamName, amount: Number(existingSale.soldPrice) },
          soldCount: room.soldCount,
          unsoldCount: room.unsoldCount
        });
        return res.json({
          message: "Previously committed sale recovered.",
          nextPlayer: recoveredNextPlayer,
          soldCount: room.soldCount,
          unsoldCount: room.unsoldCount
        });
      }
      return res.status(409).json({ message: "This player has already been sold in this room." });
    }

    let team = await Team.findOne({ roomId, teamName });

    if (!team) {
      return res.status(404).json({
        message: "Team not found in this room."
      });
    }

    if (team.purse < bidValue) {
      return res.status(400).json({
        message: "Insufficient purse balance."
      });
    }

    const overseas = nationality(playerProfile);
    if (overseas === null) return res.status(409).json({ message: "Player nationality must be verified before sale." });
    const isIndian = !overseas;

    if (!isIndian && (team.overseasCount || 0) >= 8) {
      return res.status(400).json({
        message: "Maximum 8 overseas players allowed."
      });
    }

    if ((team.squad || []).length >= 25) {
      return res.status(400).json({ message: "Squad is full." });
    }

    const activeId = String(currentPlayer._id || currentPlayer.id || "");
    const stateBeforeClaim = await AuctionState.findOne({ roomId }).lean();
    const claimed = await fencedResolutionWrite(session => AuctionState.findOneAndUpdate({
      roomId,
      currentIndex: Number(room.currentIndex || 0),
      unsoldCurrentIndex: Number(room.unsoldCurrentIndex || 0),
      currentBid: bidValue,
      leadingTeam: String(teamName).trim().toUpperCase(),
      timerStatus: "EXPIRING",
      isPaused: { $ne: true },
      rtmState: null,
      $or: [
        { activePlayerId: activeId },
        { activePlayerId: null },
        { activePlayerId: { $exists: false } }
      ]
    }, {
      $set: { timerStatus: "RESOLVING", activePlayerId: activeId }
    }, { new: true, ...(session ? { session } : {}) }));
    if (!claimed) {
      return res.status(409).json({ message: "Another auction action is already resolving this sale. Please wait for the room to sync." });
    }
    claimContext = {
      activeId,
      previousStatus: stateBeforeClaim?.timerStatus || "EXPIRING"
    };
    room.timerStatus = "RESOLVING";
    req.app.get("stopServerTimer")?.(roomId);
    req.app.get("cancelAIBotDecisions")?.(roomId);

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await assertResolutionFence(session);
        const existingSale = await SoldPlayer.findOne(auctionRecordFilter({ roomId, player: currentPlayer, nameField: 'playerName' })).session(session);
        if (existingSale) throw Object.assign(new Error("This player has already been sold in this room."), { code: 11000 });
        const saleTeam = await Team.findOne({ roomId, teamName }).session(session);
        if (!saleTeam) throw new Error("Team not found in this room.");
        if (saleTeam.exitStatus && saleTeam.exitStatus !== "ACTIVE") throw new Error("This franchise is frozen and cannot complete purchases.");
        if (Number(saleTeam.purse) < bidValue) throw new Error("Insufficient purse balance.");
        if (!isIndian && Number(saleTeam.overseasCount || 0) >= 8) throw new Error("Maximum 8 overseas players allowed.");
        if ((saleTeam.squad || []).length >= Number(saleTeam.maxSquadSize || 25)) throw new Error("Squad is full.");

        await SoldPlayer.create([{
          roomId,
          playerName: currentPlayer.name,
          ...(room.edition === EDITIONS.IPL_2026_MINI || room.edition === EDITIONS.IPL_2025_MEGA ? { edition: room.edition } : {}),
          ...(catalogIdFor(currentPlayer) != null ? { catalogId: catalogIdFor(currentPlayer) } : {}),
          teamName,
          soldPrice: bidValue
        }], { session });
        saleTeam.purse -= bidValue;
        saleTeam.squad.push({
          playerId: currentPlayer.catalogId != null ? `${room.edition || "auction"}-${currentPlayer.catalogId}` : String(currentPlayer._id || currentPlayer.id || ""),
          playerName: currentPlayer.name,
          photoUrl: currentPlayer.photoUrl || currentPlayer.imageUrl || "",
          role: playerProfile.role || currentPlayer.role,
          primaryRole: playerProfile.primaryRole || playerProfile.role || currentPlayer.role,
          secondaryRole: playerProfile.secondaryRole || null,
          country: playerProfile.country || currentPlayer.country,
          countryCode: playerProfile.countryCode || null,
          isOverseas: overseas,
          isWicketkeeper: playerProfile.isWicketkeeper ?? false,
          battingStyle: playerProfile.battingStyle || currentPlayer.battingStyle,
          bowlingStyle: playerProfile.bowlingStyle || currentPlayer.bowlingStyle,
          classificationSource: playerProfile.classificationSource || null,
          dateOfBirth: parseDateOfBirth(currentPlayer.dateOfBirth, {
            sourceFormat: room.edition === EDITIONS.IPL_2026_MINI ? "DMY" : "auto"
          }),
          age: currentPlayer.age,
          cappedStatus: currentPlayer.cappedStatus || currentPlayer.classification,
          testCaps: currentPlayer.testCaps,
          odiCaps: currentPlayer.odiCaps,
          t20Caps: currentPlayer.t20Caps,
          ipl2025Matches: currentPlayer.ipl2025Matches,
          price: bidValue
        });
        if (isIndian) saleTeam.indianCount = (saleTeam.indianCount || 0) + 1;
        else saleTeam.overseasCount = (saleTeam.overseasCount || 0) + 1;
        await saleTeam.save({ session });
        team = saleTeam;

        if (room.acceleratedMode) {
          await UnsoldPlayer.updateOne(
            { ...auctionRecordFilter({ roomId, player: currentPlayer }), recalled: { $ne: true } },
            { $set: { recalled: true } },
            { session }
          );
        }
      });
    } finally {
      await session.endSession();
    }

    await advancePlayer(roomId);
    room.rtmState = null;
    room.soldCount = await SoldPlayer.countDocuments({ roomId });
    room.unsoldCount = await UnsoldPlayer.countDocuments({ roomId, recalled: { $ne: true } });
    await fencedResolutionWrite(session => AuctionState.updateOne(
      { roomId }, { $set: { rtmState: null, soldCount: room.soldCount, unsoldCount: room.unsoldCount } },
      session ? { session } : {}
    ));

    const nextPlayer = formatActivePlayer(getActivePlayer(room)) || null;
    await req.app?.get("publishAuctionAdvance")?.(roomId, {
      nextPlayer,
      playerId: currentPlayer._id || currentPlayer.id,
      isSold: true,
      winningTeam: teamName,
      result: { playerId: activeId, player: currentPlayer.name, status: "SOLD", team: teamName, amount: bidValue },
      soldCount: room.soldCount,
      unsoldCount: room.unsoldCount
    });
    claimContext = null;

    // Publish the anthem only after the sale transaction has committed. The
    // persisted team's canonical name and active player ID make this room-wide
    // notification authoritative and stable for client-side deduplication.
    req.app?.get("io")?.to(roomId).emit("triggerBanner", {
      roomId,
      saleConfirmed: true,
      soldInfo: {
        saleId: `${roomId}|${String(currentPlayer._id || currentPlayer.id || currentPlayer.catalogId || currentPlayer.name)}`,
        playerId: String(currentPlayer._id || currentPlayer.id || currentPlayer.catalogId || ""),
        teamId: String(team._id || ""),
        edition: room.edition || EDITIONS.IPL_2025_MEGA,
        player: currentPlayer.name,
        team: team.teamName,
        amount: bidValue,
        role: playerProfile.role || currentPlayer.role,
        country: playerProfile.country || currentPlayer.country
      }
    });

    if ((team.squad || []).length >= 25 && team.exitStatus === "ACTIVE") {
      try {
        await require("./franchiseExit.controller").beginExitInternal({
          roomId,
          teamName: String(teamName).trim().toUpperCase(),
          trigger: "AUTO_25",
          actor: "SYSTEM",
          io: req.app?.get("io")
        });
      } catch (exitError) {
        console.error("Automatic franchise exit could not be started:", exitError.code || exitError.name || "EXIT_ERROR");
      }
    }

    return res.json({
      message: `${currentPlayer.name} sold!`,
      nextPlayer,
      updatedTeam: team,
      soldCount: room.soldCount,
      unsoldCount: room.unsoldCount
    });
  } catch (error) {
    if (claimContext && String(getActivePlayer(roomStates[req.body?.roomId] || { players: [] })?._id || getActivePlayer(roomStates[req.body?.roomId] || { players: [] })?.id || "") === claimContext.activeId) {
      await fencedResolutionWrite(session => AuctionState.updateOne(
        { roomId: req.body?.roomId, activePlayerId: claimContext.activeId, timerStatus: "RESOLVING" },
        { $set: { timerStatus: claimContext.previousStatus || "EXPIRING" } }, session ? { session } : {}
      )).catch(restoreError => console.error("Could not restore sale resolution state:", restoreError.message));
      const liveRoom = roomStates[req.body?.roomId];
      if (liveRoom) liveRoom.timerStatus = claimContext.previousStatus || "EXPIRING";
      req.app?.get("io")?.to(String(req.body?.roomId || "").trim().toUpperCase()).emit("auctionAdjudicationError", {
        roomId: req.body?.roomId,
        playerId: claimContext.activeId,
        message: "The sale could not be completed. The auction state was restored; reconnect or retry after the room syncs."
      });
    }
    if (error.code === 11000) {
      return res.status(409).json({ message: "This player has already been sold in this room." });
    }
    return res.status(500).json({ message: error.message });
  }
};

exports.markUnsold = async (req, res) => {
  let claimContext = null;
  try {
    const { roomId, playerId } = req.body;
    if (!roomId) return res.status(400).json({ message: "Room ID is required." });

    try {
      await loadPlayers(roomId);
    } catch (loadErr) {
      if (/not found/i.test(loadErr.message)) return res.status(404).json({ message: loadErr.message });
      throw loadErr;
    }

    const room = roomStates[roomId];
    const currentPlayer = getActivePlayer(room);
    if (!currentPlayer) return res.status(400).json({ message: "Auction is already complete." });

    const activeId = String(currentPlayer._id || currentPlayer.id || "");
    if (playerId && activeId !== String(playerId)) {
      return res.status(409).json({ message: "This auction action is stale. The current player has changed." });
    }
    if (room.isPaused || room.rtmState?.active) {
      return res.status(409).json({ message: "The auction is paused or an RTM decision is pending." });
    }
    if (Number(room.currentBid || 0) > 0 || String(room.leadingTeam || "None").toUpperCase() !== "NONE") {
      return res.status(409).json({ message: "This player has an accepted bid. The host cannot pass a player after bidding has started." });
    }

    const stateBeforeClaim = await AuctionState.findOne({ roomId });
    if (!stateBeforeClaim) return res.status(404).json({ message: "Auction state was not found." });

    const isHost = req.roomMembership?.userType === "HOST";
    if (!isHost && stateBeforeClaim.timerStatus !== "EXPIRING") {
      return res.status(403).json({ message: "Only the host can manually pass a player. A fallback manager can resolve only an expired player." });
    }

    const allowedStatuses = ["ACTIVE", "EXPIRING", "RESOLVED", null];
    if (!allowedStatuses.includes(stateBeforeClaim.timerStatus ?? null)) {
      return res.status(409).json({ message: "Another auction action is already resolving this player." });
    }

    const activeIdFilter = {
      $or: [
        { activePlayerId: activeId },
        { activePlayerId: null },
        { activePlayerId: { $exists: false } }
      ]
    };
    const claimed = await fencedResolutionWrite(session => AuctionState.findOneAndUpdate({
      roomId,
      currentIndex: Number(room.currentIndex || 0),
      unsoldCurrentIndex: Number(room.unsoldCurrentIndex || 0),
      currentBid: 0,
      leadingTeam: "None",
      isPaused: { $ne: true },
      rtmState: null,
      timerStatus: { $in: allowedStatuses },
      ...activeIdFilter
    }, {
      $set: { timerStatus: "RESOLVING", deadlineAt: null, timeLeft: 0, activePlayerId: activeId }
    }, { new: true, ...(session ? { session } : {}) }));

    if (!claimed) {
      return res.status(409).json({ message: "The player changed or another auction action was accepted. Please sync and try again." });
    }

    claimContext = {
      activeId,
      previousStatus: stateBeforeClaim.timerStatus || "RESOLVED",
      previousDeadlineAt: stateBeforeClaim.deadlineAt || null,
      previousTimeLeft: Number(stateBeforeClaim.timeLeft || 0)
    };
    room.timerStatus = "RESOLVING";

    req.app.get("stopServerTimer")?.(roomId);
    req.app.get("cancelAIBotDecisions")?.(roomId);

    const unsoldFilter = auctionRecordFilter({ roomId, player: currentPlayer });
    await fencedResolutionWrite(async session => {
    if (!room.acceleratedMode) {
      const existing = await UnsoldPlayer.findOne(unsoldFilter).session(session || null);
      if (!existing) {
        const [unsoldPlayer] = await UnsoldPlayer.create([{
          roomId,
          name: currentPlayer.name,
          role: currentPlayer.role,
          country: currentPlayer.country,
          basePrice: currentPlayer.basePrice,
          setName: currentPlayer.setName,
          setNumber: currentPlayer.setNumber,
          ...(room.edition === EDITIONS.IPL_2026_MINI || room.edition === EDITIONS.IPL_2025_MEGA ? {
            edition: room.edition,
            ...(room.edition === EDITIONS.IPL_2026_MINI ? {
              catalogSnapshot: {
                ...currentPlayer,
                dateOfBirth: parseDateOfBirth(currentPlayer.dateOfBirth, { sourceFormat: "DMY" })
              }
            } : {})
          } : {}),
          ...(catalogIdFor(currentPlayer) != null ? { catalogId: catalogIdFor(currentPlayer) } : {}),
          recalled: false
        }], session ? { session } : {});
        await AuctionState.updateOne({ roomId }, { $addToSet: { unsoldPlayerIds: unsoldPlayer._id } }, session ? { session } : {});
      }
    } else {
      // A second unsold result in the recall round must remove this player
      // from the recall pool, otherwise the same player can be offered again.
      await UnsoldPlayer.updateOne(unsoldFilter, { $set: { recalled: true } }, session ? { session } : {});
    }
    });

    await advancePlayer(roomId);
    room.currentBid = 0;
    room.leadingTeam = "None";
    room.rtmState = null;
    room.deadlineAt = null;
    room.timeLeft = 0;
    room.unsoldCount = await UnsoldPlayer.distinct("name", { roomId, recalled: { $ne: true } })
      .then(names => names.filter(Boolean).length);
    room.soldCount = await SoldPlayer.countDocuments({ roomId });

    const nextPlayer = formatActivePlayer(getActivePlayer(room)) || null;
    const publish = req.app.get("publishAuctionAdvance");
    if (typeof publish === "function") {
      await publish(roomId, {
        nextPlayer,
        playerId: activeId,
        isSold: false,
        result: { playerId: activeId, player: currentPlayer.name, status: "UNSOLD", team: "None", amount: 0 },
        soldCount: room.soldCount,
        unsoldCount: room.unsoldCount
      });
    } else {
      await fencedResolutionWrite(session => AuctionState.updateOne({ roomId }, {
        $set: {
          activePlayerId: nextPlayer ? String(nextPlayer._id || nextPlayer.id || "") : null,
          currentBid: 0,
          leadingTeam: "None",
          timerStatus: "RESOLVED",
          deadlineAt: null
        }
      }, session ? { session } : {}));
      req.app.get("io")?.to(roomId).emit("auctionAdvanced", {
        roomId, playerId: activeId, isSold: false, nextPlayer,
        result: { playerId: activeId, player: currentPlayer.name, status: "UNSOLD", team: "None", amount: 0 },
        soldCount: room.soldCount, unsoldCount: room.unsoldCount
      });
    }

    claimContext = null;
    return res.json({
      message: "Player passed and marked unsold.",
      nextPlayer,
      soldCount: room.soldCount,
      unsoldCount: room.unsoldCount
    });
  } catch (error) {
    if (claimContext && String(getActivePlayer(roomStates[req.body?.roomId] || { players: [] })?._id || getActivePlayer(roomStates[req.body?.roomId] || { players: [] })?.id || "") === claimContext.activeId) {
      const { activeId, previousStatus, previousDeadlineAt, previousTimeLeft } = claimContext;
      await fencedResolutionWrite(session => AuctionState.updateOne(
        { roomId: req.body?.roomId, activePlayerId: activeId, timerStatus: "RESOLVING" },
        { $set: { timerStatus: previousStatus, deadlineAt: previousDeadlineAt, timeLeft: previousTimeLeft } }, session ? { session } : {}
      )).catch(restoreError => console.error("Could not restore auction after failed pass:", restoreError.message));
      const live = roomStates[req.body?.roomId];
      if (live) live.timerStatus = previousStatus;
      if (live && previousStatus === "ACTIVE" && previousDeadlineAt && new Date(previousDeadlineAt).getTime() > Date.now()) {
        live.deadlineAt = new Date(previousDeadlineAt).getTime();
        live.timeLeft = Math.max(0, Math.ceil((live.deadlineAt - Date.now()) / 1000));
        req.app.get("startServerTimer")?.(req.body.roomId, true);
      }
      req.app?.get("io")?.to(String(req.body?.roomId || "").trim().toUpperCase()).emit("auctionAdjudicationError", {
        roomId: req.body?.roomId,
        playerId: activeId,
        message: "The player could not be passed. The auction state was restored; please try again."
      });
    }
    if (error?.code === 11000) return res.status(409).json({ message: "This player has already been marked unsold in this round." });
    return res.status(500).json({ message: error.message || "Could not pass this player." });
  }
};

exports.forceUnsoldRecovery = async (req, res) => {
  try {
    const roomId = String(req.body?.roomId || '').trim().toUpperCase();
    const playerId = String(req.body?.playerId || '');
    if (!roomId || !playerId) return res.status(400).json({ success: false, message: 'Room and active player are required.' });
    const recover = req.app?.get('forceUnsoldRecovery');
    if (!recover) return res.status(503).json({ success: false, message: 'Auction recovery is unavailable.' });
    const result = await recover(roomId, playerId);
    return res.status(result.success ? 200 : 409).json(result);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Could not recover this auction player.' });
  }
};

exports.getAuctionMode = async (req, res) => {
  try {
    const { roomId } = req.params;

    if (!roomId) {
      return res.status(400).json({ message: "Room ID is required." });
    }

    try {
      await loadPlayers(roomId);
    } catch (loadErr) {
      if (/not found/i.test(loadErr.message)) {
        return res.status(404).json({ message: loadErr.message });
      }
      throw loadErr;
    }

    return res.json({
      acceleratedMode: roomStates[roomId].acceleratedMode
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

exports.claimTeam = async (req, res) => {
  try {
    const rawRoomId = req.body.roomId || req.params.roomId;
    const teamName = String(req.body.teamName || '').trim().toUpperCase();
    const managerName = String(req.body.managerName || '').trim();

    if (!rawRoomId || !teamName || !managerName) {
      return res.status(400).json({
        success: false,
        message: "Room, team and manager name are required."
      });
    }

    const roomId = String(rawRoomId).trim().toUpperCase();

    // An authenticated participant returning from Back/refresh resumes their
    // existing franchise. A valid token cannot be used to claim a second one.
    const sessionTokenHeader = req.get?.('x-session-token');
    const existingMembership = await isValidRoomSession(
      roomId,
      String(req.get?.('x-team-name') || '').trim().toUpperCase(),
      String(req.get?.('x-manager-name') || '').trim(),
      sessionTokenHeader
    ) || await findRoomSessionMembership(roomId, sessionTokenHeader);
    if (existingMembership) {
      if (existingMembership.teamName !== teamName) {
        return res.status(409).json({ success: false, message: `This room session already controls ${existingMembership.teamName}.` });
      }
      const existingRoom = await AuctionRoom.findOne({ roomCode: roomId }).lean();
      return res.json({
        success: true,
        message: 'Your existing franchise was restored.',
        auctionType: existingRoom.auctionType,
        edition: resolveEdition(existingRoom),
        retentionMode: existingRoom.retentionMode,
        retentionFinalized: Boolean(existingRoom.retentionFinalized),
        sessionToken: sessionTokenHeader
      });
    }

    const room = await AuctionRoom.findOne({ roomCode: roomId });

    if (!room) {
      return res.status(404).json({
        success: false,
        message: "Auction room not found."
      });
    }

    if (['IN_PROGRESS', 'EXIT_PROCESSING', 'COMPLETED'].includes(room.auctionStatus)) {
      return res.status(409).json({
        success: false,
        message: room.auctionStatus === 'COMPLETED'
          ? 'This auction has completed. New franchise assignments are closed.'
          : 'The auction has already started. New franchise assignments are closed.'
      });
    }

    const team = await Team.findOne({ roomId, teamName });

    if (!team) {
      return res.status(404).json({
        success: false,
        message: "Team not found."
      });
    }

    if (!(room.teams || []).some(item => item.teamName === teamName)) {
      return res.status(404).json({
        success: false,
        message: "Franchise not registered in this room."
      });
    }

    const sessionToken = createSessionToken();
    const claimedRoom = await AuctionRoom.findOneAndUpdate(
      {
        roomCode: roomId,
        teams: { $elemMatch: { teamName, userId: { $in: ["", null] } } }
      },
      {
        $set: {
          "teams.$.userId": managerName,
          "teams.$.userType": "MANAGER",
          "teams.$.sessionToken": hashSessionToken(sessionToken)
        }
      },
      { new: true }
    );
    if (!claimedRoom) {
      return res.status(409).json({ success: false, message: "This franchise has already been claimed." });
    }

    const io = req.app?.get('io');
    const participantCount = countHumanParticipants(claimedRoom.teams || []);
    io?.to(roomId).emit('roomParticipantsUpdated', { participantCount, participantCapacity: (claimedRoom.teams || []).length });
    return res.json({
      success: true,
      message: "Team claimed successfully.",
      auctionType: claimedRoom.auctionType,
      edition: resolveEdition(claimedRoom),
      retentionMode: claimedRoom.retentionMode,
      retentionFinalized: Boolean(claimedRoom.retentionFinalized),
      sessionToken
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

exports.getRetentionLobby = async (req, res) => {
  try {
    const rawRoomId = req.params.roomId || req.query.roomId;

    if (!rawRoomId) {
      return res.status(400).json({
        success: false,
        message: "Room ID is required."
      });
    }

    const roomId = String(rawRoomId).trim().toUpperCase();

    const auctionRoom = await AuctionRoom.findOne({
      roomCode: roomId
    }).lean();

    if (!auctionRoom) {
      return res.status(404).json({
        success: false,
        message: "Auction room not found."
      });
    }

    if (resolveEdition(auctionRoom) === EDITIONS.IPL_2026_MINI) {
      const retained = get2026RetainedByTeam();
      const roomTeams = await Team.find({ roomId }).lean();
      const teamStatus = Object.entries(retained).map(([teamName, players]) => {
        const roomTeam = (auctionRoom.teams || []).find(team => team.teamName === teamName);
        const teamRecord = roomTeams.find(team => team.teamName === teamName);
        return {
          teamName,
          managerName: roomTeam?.userId || "",
          isClaimed: Boolean(roomTeam?.userId),
          isHost: roomTeam?.userType === "HOST",
          retentionConfirmed: true,
          retainedSalaryTotalRupees: players.reduce((sum, player) => sum + salaryCroresToRupees(player.salaryCrores), 0),
          remainingPurse: teamRecord?.purse ?? null,
          rtmCardsRemaining: 0,
          retainedPlayers: players.map(player => ({
            playerName: player.name,
            role: player.type,
            salaryCrores: player.salaryCrores,
            salaryRupees: salaryCroresToRupees(player.salaryCrores)
          }))
        };
      });
      return res.json({
        success: true,
        roomId,
        edition: EDITIONS.IPL_2026_MINI,
        retentionMode: "OFFICIAL_2026_DATA",
        retentionStatus: "FINALIZED",
        retentionFinalized: true,
        teams: teamStatus,
        totalTeams: teamStatus.length,
        confirmedTeams: teamStatus.length,
        rules: {
          startingPurseCrores: MINI_STARTING_PURSE_CRORES,
          retainedSalaryDeduction: true,
          purseStatus: "125CR_MINUS_RETAINED",
          rtmStatus: "NOT_CONFIGURED"
        }
      });
    }

    if (auctionRoom.auctionType !== "mega") {
      return res.status(400).json({
        success: false,
        message: "Retention is only available for mega auctions."
      });
    }

    const teams = await Team.find({ roomId }).lean();

    const teamStatus = teams.map(team => {
      const roomTeam = (auctionRoom.teams || []).find(t => t.teamName === team.teamName);
      const isClaimed = Boolean(roomTeam && roomTeam.userId);
      const isHost = Boolean(roomTeam && roomTeam.userType === "HOST");
      const managerName = roomTeam?.userId || "";
      const squad2024 = (completeSquads.teams && completeSquads.teams[team.teamName]) || [];

      let retained = (team.retentionSelection && team.retentionSelection.length > 0)
        ? team.retentionSelection
        : [];

      if ((!retained || retained.length === 0) && auctionRoom.retentionMode === "OFFICIAL_2025") {
        const official = retainedPlayers[team.teamName] || [];
        const uncappedSet = new Set([
          "MS Dhoni", "Abhishek Porel", "Rahul Tewatia", "Shahrukh Khan",
          "Harshit Rana", "Ramandeep Singh", "Mohsin Khan", "Ayush Badoni",
          "Shashank Singh", "Prabhsimran Singh", "Yash Dayal", "Sandeep Sharma"
        ]);
        let cappedIdx = 0;
        retained = official.map((p, idx) => {
          const isUncapped = uncappedSet.has(p.playerName);
          const cappedStatus = isUncapped ? "Uncapped" : "Capped";
          const simPrice = cappedStatus === "Capped"
            ? (RETENTION_RULES.CAPPED_SLABS[cappedIdx++] || 140000000)
            : RETENTION_RULES.UNCAPPED_INDIAN_PRICE;
          return {
            playerName: p.playerName,
            country: p.country,
            role: p.role,
            cappedStatus,
            photoUrl: getPlayerPhoto(p.playerName),
            historicalRetentionPrice: p.price,
            simulatorRetentionPrice: simPrice,
            retentionOrder: idx + 1
          };
        });
      } else {
        retained = retained.map(p => ({
          ...p,
          photoUrl: p.photoUrl || getPlayerPhoto(p.playerName || p.name)
        }));
      }

      return {
        teamName: team.teamName,
        managerName,
        isClaimed,
        isHost,
        retentionConfirmed: Boolean(team.retentionConfirmed),
        retentionConfirmedAt: team.retentionConfirmedAt,
        retentionCost: team.retentionCost || 0,
        remainingPurse: team.purse,
        rtmCardsRemaining: team.rtmCardsRemaining,
        retainedPlayers: retained,
        squad: team.squad || [],
        seasonCaptain: team.seasonCaptain || null,
        squad2024
      };
    });

    return res.json({
      success: true,
      roomId,
      host: auctionRoom.host,
      retentionMode: auctionRoom.retentionMode,
      retentionStatus: auctionRoom.retentionStatus,
      retentionFinalized: Boolean(auctionRoom.retentionFinalized),
      teams: teamStatus,
      totalTeams: teams.length,
      confirmedTeams: teams.filter(team => team.retentionConfirmed).length
    });

  } catch (error) {
    console.error("GET RETENTION LOBBY ERROR:", error);

    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

exports.autoBotRetention = async (req, res) => {
  try {
    const roomId = String(req.body.roomId || req.params.roomId || '').trim().toUpperCase();
    if (!roomId) return res.status(400).json({ success: false, message: 'Room ID is required.' });
    if (req.roomMembership?.userType !== 'HOST') return res.status(403).json({ success: false, message: 'Host authorization is required.' });
    const room = await AuctionRoom.findOne({ roomCode: roomId });
    if (!room) return res.status(404).json({ success: false, message: 'Auction room not found.' });

    // Official 2025 and supplied 2026 retention datasets are authoritative and
    // already applied during room creation. AI selection is only for custom mode.
    if (resolveEdition(room) === EDITIONS.IPL_2026_MINI || room.retentionMode !== 'CUSTOM_2024' || room.auctionType !== 'mega') {
      return res.json({ success: true, skipped: true, reason: 'EDITION_RETENTION_IS_AUTHORITATIVE' });
    }
    if (room.retentionFinalized) return res.status(409).json({ success: false, message: 'Retention has already been finalized.' });

    const botTeams = (room.teams || []).filter(item => item.userType === 'AI' || item.aiBot === true);
    const completed = [];
    const failed = [];
    for (const membership of botTeams) {
      const teamName = String(membership.teamName || '').toUpperCase();
      const state = await AIBotManager.findOneAndUpdate(
        { roomId, teamName, retentionStatus: { $in: ['PENDING', 'FAILED', 'PROCESSING'] } },
        { $set: { retentionStatus: 'PROCESSING', retentionErrorCode: null } },
        { new: true }
      );
      if (!state) {
        const existing = await Team.findOne({ roomId, teamName }).select('retentionConfirmed').lean();
        if (existing?.retentionConfirmed) completed.push(teamName);
        continue;
      }
      try {
        const eligible = (completeSquads.teams || {})[teamName] || [];
        const { players, validation } = chooseBotRetentions(eligible);
        if (!validation.valid) throw Object.assign(new Error(validation.message), { code: 'RETENTION_VALIDATION_FAILED' });
        const team = await Team.findOne({ roomId, teamName });
        if (!team) throw Object.assign(new Error('Franchise record not found.'), { code: 'TEAM_NOT_FOUND' });
        if (team.retentionConfirmed) {
          await AIBotManager.updateOne({ roomId, teamName }, { $set: { retentionStatus: 'COMPLETED', retentionCompletedAt: team.retentionConfirmedAt || new Date() } });
          completed.push(teamName);
          continue;
        }
        await settleCustomRetention(roomId, teamName, players, {}, true);
        const settledTeam = await Team.findOne({ roomId, teamName });
        await AIBotManager.updateOne({ roomId, teamName }, { $set: {
          retentionStatus: 'COMPLETED', retentionCompletedAt: settledTeam.retentionConfirmedAt,
          assessment: assessFranchise({ team: settledTeam.toObject(), edition: resolveEdition(room), strategy: state.strategy })
        } });
        completed.push(teamName);
      } catch (error) {
        await AIBotManager.updateOne({ roomId, teamName }, { $set: { retentionStatus: 'FAILED', retentionErrorCode: String(error.code || 'RETENTION_FAILED').slice(0, 80) } });
        failed.push(teamName);
      }
    }

    const teams = await Team.find({ roomId }).select('retentionConfirmed').lean();
    const allConfirmed = teams.length === 10 && teams.every(team => team.retentionConfirmed);
    room.retentionStatus = allConfirmed ? 'ALL_CONFIRMED' : 'IN_PROGRESS';
    await room.save();
    const payload = { roomId, completed, failed, allConfirmed, confirmedTeams: teams.filter(team => team.retentionConfirmed).length };
    req.app?.get('io')?.to(roomId).emit('botRetentionCompleted', payload);
    req.app?.get('io')?.to(roomId).emit('retentionUpdated', payload);
    return failed.length
      ? res.status(422).json({ success: false, ...payload, message: 'Some AI retention choices require host review.' })
      : res.json({ success: true, ...payload });
  } catch (_error) {
    return res.status(500).json({ success: false, message: 'Could not prepare AI retention selections.' });
  }
};

// SAVE CUSTOM 2024 RETENTIONS
exports.saveCustomRetention = async (req, res) => {
  try {
    const rawRoomId = req.body.roomId || req.params.roomId;
    const { teamName, playerNames } = req.body;

    if (!rawRoomId || !teamName || !Array.isArray(playerNames)) {
      return res.status(400).json({
        success: false,
        message: "Room ID, team name and player names are required."
      });
    }
    if (!req.roomMembership || req.roomMembership.teamName !== String(teamName).trim().toUpperCase()) {
      return res.status(403).json({ success: false, message: "You can only save retention choices for your selected team." });
    }

    const roomId = String(rawRoomId).trim().toUpperCase();

    const auctionRoom = await AuctionRoom.findOne({
      roomCode: roomId
    });

    if (!auctionRoom) {
      return res.status(404).json({
        success: false,
        message: "Auction room not found."
      });
    }

    if (auctionRoom.auctionType !== "mega") {
      return res.status(400).json({
        success: false,
        message: "Retention is only available for mega auctions."
      });
    }

    if (auctionRoom.retentionMode !== "CUSTOM_2024") {
      return res.status(400).json({
        success: false,
        message: "Custom retention is not enabled for this room."
      });
    }

    if (auctionRoom.retentionFinalized) {
      return res.status(400).json({
        success: false,
        message: "Retention has already been finalized."
      });
    }

    const team = await Team.findOne({
      roomId,
      teamName
    });

    if (!team) {
      return res.status(404).json({
        success: false,
        message: "Team not found in this room."
      });
    }

    if (team.exitStatus && team.exitStatus !== "ACTIVE") {
      return res.status(409).json({ success: false, message: "Retention changes are frozen for this franchise." });
    }

    if (playerNames.length > RETENTION_RULES.MAX_TOTAL_RETENTIONS) {
      return res.status(400).json({
        success: false,
        message: "Maximum 6 direct retentions are allowed."
      });
    }

    const squad = completeSquads.teams[teamName];

    if (!Array.isArray(squad)) {
      return res.status(400).json({
        success: false,
        message: "2024 squad data not found for this team."
      });
    }

    const normalized = value =>
      String(value || "").trim().toLowerCase();

    const selectedPlayers = [];
    const seenNames = new Set();

    for (const requestedName of playerNames) {
      const key = normalized(requestedName);

      if (!key || seenNames.has(key)) {
        return res.status(400).json({
          success: false,
          message: "Invalid or duplicate player selection."
        });
      }

      seenNames.add(key);

      const player = squad.find(
        item => normalized(item.name) === key
      );

      if (!player) {
        return res.status(400).json({
          success: false,
          message: `Player ${requestedName} is not in the ${teamName} 2024 squad.`
        });
      }

      selectedPlayers.push(player);
    }

    const enginePlayers = selectedPlayers.map(player => ({
      name: player.name,
      country: player.country,
      cappedStatus: player.cappedStatus
    }));

    const customResult = validateAndPriceCustomRetentions(enginePlayers, {
      allowOverseasUncapped: process.env.ALLOW_UNCAPPED_OVERSEAS_RETENTION === "true",
      overseasUncappedPrice: Number(process.env.UNCAPPED_RETENTION_PRICE || RETENTION_RULES.UNCAPPED_INDIAN_PRICE)
    });

    if (!customResult.valid) {
      return res.status(400).json({
        success: false,
        message: customResult.message || "Retention validation failed."
      });
    }

    const settled = await settleCustomRetention(roomId, teamName, selectedPlayers, {
      allowOverseasUncapped: process.env.ALLOW_UNCAPPED_OVERSEAS_RETENTION === "true",
      overseasUncappedPrice: Number(process.env.UNCAPPED_RETENTION_PRICE || RETENTION_RULES.UNCAPPED_INDIAN_PRICE)
    });
    req.app?.get("io")?.to(roomId).emit("retentionUpdated", {
      roomId, teamName, retentionCost: settled.totalDeduction, remainingPurse: settled.remainingPurse,
      rtmCardsRemaining: settled.remainingRtmCards
    });
    return res.json({ success: true, message: "Custom retention saved successfully.", teamName,
      retentionSelection: settled.retentionSelection, retentionCost: settled.totalDeduction,
      remainingPurse: settled.remainingPurse, rtmCardsRemaining: settled.remainingRtmCards });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message
    });
  }
};

exports.confirmRetention = async (req, res) => {
  try {
    const rawRoomId = req.body.roomId || req.params.roomId;
    const { teamName, managerName, confirmAllUnclaimed } = req.body;

    if (!rawRoomId || !managerName?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Room ID and manager name are required."
      });
    }
    if (!req.roomMembership || (req.roomMembership.userType !== "HOST" && req.roomMembership.teamName !== String(teamName || "").trim().toUpperCase())) {
      return res.status(403).json({ success: false, message: "You can only confirm retention for your selected team." });
    }

    const roomId = String(rawRoomId).trim().toUpperCase();

    const room = await AuctionRoom.findOne({ roomCode: roomId });

    if (!room || room.retentionFinalized) {
      return res.status(400).json({
        success: false,
        message: "Room not found or retention already finalized."
      });
    }

    const isHost = req.roomMembership.userType === "HOST";

    // Host batch confirmation for unclaimed/AI franchises
    if (confirmAllUnclaimed) {
      if (!isHost) {
        return res.status(403).json({
          success: false,
          message: "Only the host can confirm unclaimed franchises."
        });
      }

      const unclaimedTeams = (room.teams || []).filter(t => !t.userId);
      const unclaimedNames = unclaimedTeams.map(t => t.teamName);

      if (unclaimedNames.length > 0) {
        await Team.updateMany(
          { roomId, teamName: { $in: unclaimedNames } },
          { $set: { retentionConfirmed: true, retentionConfirmedAt: new Date() } }
        );
      }

      const teams = await Team.find({ roomId });
      const allConfirmed =
        teams.length === 10 &&
        teams.every(item => item.retentionConfirmed);

      await AuctionRoom.updateOne({ _id: room._id, retentionFinalized: { $ne: true } },
        { $set: { retentionStatus: allConfirmed ? "ALL_CONFIRMED" : "IN_PROGRESS" } });

      const io = req.app?.get("io");
      if (io) {
        io.to(roomId).emit("retentionUpdated", {
          roomId,
          allConfirmed,
          confirmedTeams: teams.filter(item => item.retentionConfirmed).length,
          message: "Unclaimed teams confirmed by host."
        });
      }

      return res.json({
        success: true,
        message: "All unclaimed franchises confirmed by host.",
        allConfirmed,
        confirmedTeams: teams.filter(item => item.retentionConfirmed).length
      });
    }

    if (!teamName) {
      return res.status(400).json({
        success: false,
        message: "Team name is required."
      });
    }

    const roomTeam = room.teams.find(
      item => item.teamName === teamName
    );

    const isOwner = roomTeam && roomTeam.userId === managerName.trim();
    const isHostConfirmingUnclaimed = isHost && roomTeam && !roomTeam.userId;

    if (!isOwner && !isHostConfirmingUnclaimed) {
      return res.status(403).json({
        success: false,
        message: "You have not claimed this franchise."
      });
    }

    const team = await Team.findOne({ roomId, teamName });

    if (!team) {
      return res.status(404).json({
        success: false,
        message: "Team not found."
      });
    }

    const confirmed = await Team.findOneAndUpdate(
      { _id: team._id, squad: team.squad.map(player => player.toObject()), retentionCost: team.retentionCost },
      { $set: { retentionConfirmed: true, retentionConfirmedAt: new Date() } }, { new: true }
    );
    if (!confirmed) return res.status(409).json({ success: false, message: "Retention changed. Refresh before confirming." });

    const teams = await Team.find({ roomId });

    const allConfirmed =
      teams.length === 10 &&
      teams.every(item => item.retentionConfirmed);

    await AuctionRoom.updateOne({ _id: room._id, retentionFinalized: { $ne: true } },
      { $set: { retentionStatus: allConfirmed ? "ALL_CONFIRMED" : "IN_PROGRESS" } });

    const io = req.app?.get("io");
    if (io) {
      io.to(roomId).emit("retentionUpdated", {
        roomId,
        teamName,
        allConfirmed,
        confirmedTeams: teams.filter(item => item.retentionConfirmed).length
      });
    }

    return res.json({
      success: true,
      message: `Retention confirmed successfully for ${teamName}.`,
      allConfirmed,
      confirmedTeams: teams.filter(
        item => item.retentionConfirmed
      ).length
    });

  } catch (error) {
    console.error("CONFIRM RETENTION ERROR:", error);

    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

exports.finalizeRetention = async (req, res) => {
  try {
    const rawRoomId = req.body.roomId || req.params.roomId;
    const { managerName } = req.body;

    if (!rawRoomId || !managerName?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Room ID and host name are required."
      });
    }
    if (req.roomMembership?.userType !== "HOST") {
      return res.status(403).json({ success: false, message: "Only the authenticated host can finalize retention." });
    }

    const roomId = String(rawRoomId).trim().toUpperCase();
    if (req.roomMembership?.managerName !== String(managerName).trim()) {
      return res.status(403).json({ success: false, message: "The submitted host identity does not match this room session." });
    }

    const room = await AuctionRoom.findOne({ roomCode: roomId });

    if (!room) {
      return res.status(404).json({
        success: false,
        message: "Auction room not found."
      });
    }

    // Room creation stores the creator name in room.host. Compare a
    // normalized identity so casing or accidental surrounding/repeated
    // whitespace does not reject the actual creator.
    const normalizeManagerIdentity = value =>
      String(value || "").trim().replace(/\\s+/g, " ").toLocaleLowerCase();

    const submittedHostIdentity = normalizeManagerIdentity(managerName);
    const storedHostIdentity = normalizeManagerIdentity(room.host);
    const designatedHostTeam = (room.teams || []).find(
      item => String(item.userType || "").toUpperCase() === "HOST"
    );
    const designatedHostIdentity = normalizeManagerIdentity(designatedHostTeam?.userId);

    const isStoredRoomHost =
      submittedHostIdentity &&
      (submittedHostIdentity === storedHostIdentity ||
       (designatedHostIdentity && submittedHostIdentity === designatedHostIdentity));

    if (!isStoredRoomHost) {
      console.warn("[RETENTION FINALIZE] Host authorization rejected:", {
        roomId,
        submittedManagerName: String(managerName || "").trim(),
        storedRoomHost: String(room.host || "").trim(),
        designatedHostManager: String(designatedHostTeam?.userId || "").trim()
      });
      return res.status(403).json({
        success: false,
        message: "Only the host can finalize retention."
      });
    }

    if (room.retentionFinalized) {
      return res.status(400).json({
        success: false,
        message: "Retention is already finalized."
      });
    }

    const teams = await Team.find({ roomId });

    if (teams.length !== 10 || !teams.every(team => team.retentionConfirmed)) {
      return res.status(400).json({
        success: false,
        message: "All 10 teams must confirm their retention first."
      });
    }

    const finalized = await AuctionRoom.findOneAndUpdate({
      _id: room._id, retentionFinalized: { $ne: true },
      $expr: { $eq: [{ $ifNull: ["$retentionRevision", 0] }, Number(room.retentionRevision || 0)] }
    }, { $set: { retentionStatus: "FINALIZED", retentionFinalized: true, retentionFinalizedAt: new Date() } }, { new: true });
    if (!finalized) return res.status(409).json({ success: false, message: "Retention changed. Refresh and confirm again." });

    const io = req.app?.get("io");
    if (io) {
      io.to(roomId).emit("retentionFinalizedGlobally", { roomId });
    }

    return res.json({
      success: true,
      message: "Retention finalized successfully.",
      roomId
    });
  } catch (error) {
    console.error("Finalize retention error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to finalize retention."
    });
  }
};

// -----------------------------------------------------------------------------
// RTM (RIGHT TO MATCH) CONTROLLERS
// -----------------------------------------------------------------------------
exports.submitRTMDecision = async (req, res) => {
  try {
    const rawRoomId = req.body.roomId || req.params.roomId;
    const { decision, teamName } = req.body;

    if (!rawRoomId || !decision) {
      return res.status(400).json({ success: false, message: "Room ID and decision are required." });
    }

    const roomId = String(rawRoomId).trim().toUpperCase();
    if (!req.roomMembership || req.roomMembership.teamName !== String(teamName || "").trim().toUpperCase()) {
      return res.status(403).json({ success: false, message: "This room session cannot decide for the selected franchise." });
    }
    if (!['MATCH', 'DECLINE'].includes(String(decision).trim().toUpperCase())) {
      return res.status(400).json({ success: false, message: "Choose MATCH or DECLINE." });
    }
    const activeRtm = roomStates[roomId]?.rtmState;
    if (!activeRtm?.active) return res.status(409).json({ success: false, message: "No active RTM opportunity in this room." });
    if (activeRtm.phase !== "RTM_PENDING") return res.status(409).json({ success: false, message: "The initial RTM decision window has closed." });
    if (req.roomMembership.teamName !== String(activeRtm.rtmTeam || "").trim().toUpperCase()) {
      return res.status(403).json({ success: false, message: `Only the ${activeRtm.rtmTeam} manager can decide this RTM.` });
    }

    // Prefer the centralized server-level resolver to ensure unified Socket.IO & timer synchronization
    const resolver = req.app?.get("resolveRTMDecision");
    if (typeof resolver === "function") {
      const outcome = await resolver(roomId, String(decision).trim().toUpperCase(), "MANUAL", req.roomMembership.managerName);
      if (!outcome.success) {
        return res.status(400).json(outcome);
      }
      return res.json(outcome);
    }

    try {
      await loadPlayers(roomId);
    } catch (loadErr) {
      if (/not found/i.test(loadErr.message)) {
        return res.status(404).json({ message: loadErr.message });
      }
      throw loadErr;
    }
    const room = roomStates[roomId];
    if (!room || !room.rtmState || !room.rtmState.active) {
      return res.status(409).json({ success: false, message: "No active RTM opportunity in this room." });
    }

    const { player, rtmTeam, highestBidder, highestBid } = room.rtmState;
    const auctionRoom = await AuctionRoom.findOne({ roomCode: roomId }).lean();
    const isHost = Boolean(auctionRoom && (auctionRoom.host === managerName));
    const isRtmTeamManager = teamName === rtmTeam;

    if (!isRtmTeamManager && !isHost) {
      return res.status(403).json({ success: false, message: `Only ${rtmTeam} manager or host can respond to this RTM.` });
    }

    let result;
    if (decision === "MATCH") {
      result = await executeRTMMatch(roomId, player, rtmTeam, highestBidder, highestBid);
    } else {
      result = await executeRTMDecline(roomId, player, highestBidder, highestBid);
    }

    // Clear active RTM state
    room.rtmState = null;
    room.isPaused = false;
    room.currentBid = 0;
    room.leadingTeam = "None";
    room.timerLimit = [5, 6, 10].includes(Number(room.nextTimerLimit)) ? Number(room.nextTimerLimit) : ([5, 6, 10].includes(Number(room.timerLimit)) ? Number(room.timerLimit) : 6);
    room.timeLeft = room.timerLimit;

    await AuctionState.updateOne({ roomId }, {
      $set: {
        rtmState: null,
        isPaused: false
      }
    });

    await advancePlayer(roomId);
    const nextPlayer = formatActivePlayer(getActivePlayer(room));

    const [soldCount, unsoldCount] = await Promise.all([
      SoldPlayer.countDocuments({ roomId }),
      UnsoldPlayer.countDocuments({ roomId, recalled: { $ne: true } })
    ]);
    room.soldCount = soldCount;
    room.unsoldCount = unsoldCount;

    const io = req.app?.get("io");
    if (io) {
      io.to(roomId).emit("rtmDecisionResult", {
        roomId,
        decision: result.isRtm ? "MATCHED" : "DECLINED",
        winningTeam: result.winningTeam,
        originalBidder: highestBidder,
        amount: result.amount,
        player,
        rtmCardsRemaining: result.rtmCardsRemaining,
        nextPlayer
      });

      io.to(roomId).emit("triggerBanner", {
        roomId,
        saleConfirmed: true,
        soldInfo: {
          player: player.name,
          team: result.winningTeam,
          amount: result.amount,
          role: player.role,
          country: player.country,
          isRtm: result.isRtm,
          matchedFrom: result.isRtm ? highestBidder : null
        }
      });

      io.to(roomId).emit("playerSold", {
        nextPlayer,
        roomId,
        playerId: player._id || player.id,
        isSold: true,
        winningTeam: result.winningTeam,
        isRtm: result.isRtm
      });
    }

    return res.json({
      success: true,
      decision: result.isRtm ? "MATCHED" : "DECLINED",
      result,
      nextPlayer
    });

  } catch (error) {
    console.error("SUBMIT RTM DECISION ERROR:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getRTMStatus = async (req, res) => {
  try {
    const rawRoomId = req.params.roomId || req.query.roomId;
    if (!rawRoomId) return res.status(400).json({ message: "Room ID is required." });
    const roomId = String(rawRoomId).trim().toUpperCase();
    try {
      await loadPlayers(roomId);
    } catch (loadErr) {
      if (/not found/i.test(loadErr.message)) {
        return res.status(404).json({ message: loadErr.message });
      }
      throw loadErr;
    }
    const room = roomStates[roomId];
    return res.json({
      rtmState: room?.rtmState || null
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

exports.submitRTMCounterBid = async (req, res) => {
  try {
    const rawRoomId = req.body.roomId || req.params.roomId;
    const { counterBidAmount, noIncrease, teamName } = req.body;
    if (!rawRoomId) {
      return res.status(400).json({ success: false, message: "Room ID is required." });
    }
    const roomId = String(rawRoomId).trim().toUpperCase();
    if (!req.roomMembership || req.roomMembership.teamName !== String(teamName || "").trim().toUpperCase()) {
      return res.status(403).json({ success: false, message: "This room session cannot submit the selected team's counter-bid." });
    }
    const activeRtm = roomStates[roomId]?.rtmState;
    if (!activeRtm?.active || activeRtm.phase !== "RTM_COUNTER_BID_PENDING") {
      return res.status(409).json({ success: false, message: "No active RTM counter-bid window in this room." });
    }
    if (req.roomMembership.teamName !== String(activeRtm.highestBidder || "").trim().toUpperCase()) {
      return res.status(403).json({ success: false, message: `Only the ${activeRtm.highestBidder} manager can submit the counter-bid.` });
    }
    const handler = req.app?.get("handleRTMCounterBidSubmission");
    if (typeof handler === "function") {
      const outcome = await handler(roomId, counterBidAmount, noIncrease === true, req.roomMembership.teamName);
      if (!outcome.success) {
        return res.status(400).json(outcome);
      }
      return res.json(outcome);
    }
    return res.status(500).json({ success: false, message: "Handler not initialized." });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.submitRTMFinalDecision = async (req, res) => {
  try {
    const rawRoomId = req.body.roomId || req.params.roomId;
    const { decision, teamName } = req.body;
    if (!rawRoomId || !decision) {
      return res.status(400).json({ success: false, message: "Room ID and decision are required." });
    }
    const roomId = String(rawRoomId).trim().toUpperCase();
    if (!req.roomMembership || req.roomMembership.teamName !== String(teamName || "").trim().toUpperCase()) {
      return res.status(403).json({ success: false, message: "This room session cannot decide for the selected franchise." });
    }
    if (!['MATCH', 'DECLINE'].includes(String(decision).trim().toUpperCase())) {
      return res.status(400).json({ success: false, message: "Choose MATCH or DECLINE." });
    }
    const activeRtm = roomStates[roomId]?.rtmState;
    if (!activeRtm?.active || activeRtm.phase !== "RTM_FINAL_DECISION_PENDING") {
      return res.status(409).json({ success: false, message: "No active final RTM decision in this room." });
    }
    if (req.roomMembership.teamName !== String(activeRtm.rtmTeam || "").trim().toUpperCase()) {
      return res.status(403).json({ success: false, message: `Only the ${activeRtm.rtmTeam} manager can make the final RTM decision.` });
    }
    const resolver = req.app?.get("resolveRTMDecision");
    if (typeof resolver === "function") {
      const outcome = await resolver(roomId, String(decision).trim().toUpperCase(), "MANUAL", req.roomMembership.managerName);
      if (!outcome.success) {
        return res.status(400).json(outcome);
      }
      return res.json(outcome);
    }
    return res.status(500).json({ success: false, message: "Resolver not initialized." });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getRoomPlayerPool = async (req, res) => {
  try {
    const rawRoomId = req.params.roomId || req.query.roomId;

    if (!rawRoomId) {
      return res.status(400).json({ message: "Room ID is required." });
    }

    const roomId = String(rawRoomId).trim().toUpperCase();

    // This endpoint must return the queue for this room only.
    // Never replace a failed room queue with the global Player collection.
    await loadPlayers(roomId);

    const room = roomStates[roomId];

    if (!room || !Array.isArray(room.players) || room.players.length === 0) {
      return res.status(503).json({
        message: "The auction player queue is not available for this room yet."
      });
    }

    const [soldDocs, unsoldDocs] = await Promise.all([
      SoldPlayer.find({ roomId }).lean(),
      UnsoldPlayer.find({ roomId, recalled: { $ne: true } }).lean()
    ]);

    const soldMap = new Map();
    const soldCatalogMap = new Map();
    soldDocs.forEach(sold => {
      const norm = normalizePlayerName(sold.playerName || sold.name);
      if (norm) {
        soldMap.set(norm, {
          teamName: sold.teamName,
          soldPrice: sold.soldPrice
        });
      }
      if (sold.catalogId != null) soldCatalogMap.set(Number(sold.catalogId), { teamName: sold.teamName, soldPrice: sold.soldPrice });
    });

    const unsoldSet = new Set();
    const unsoldCatalogSet = new Set();
    unsoldDocs.forEach(player => {
      const norm = normalizePlayerName(player.name || player.playerName);
      if (norm) unsoldSet.add(norm);
      if (player.catalogId != null) unsoldCatalogSet.add(Number(player.catalogId));
    });

    const activeIdx = getActiveIndex(room);

    const pool = room.players.map((player, idx) => {
      const playerName = player.name || player.playerName;
      const norm = normalizePlayerName(playerName);

      let status = "UPCOMING";
      let winningTeam = null;
      let soldPrice = null;

      const catalogSale = player.catalogId == null ? null : soldCatalogMap.get(Number(player.catalogId));
      if (catalogSale || soldMap.has(norm)) {
        status = "SOLD";
        winningTeam = (catalogSale || soldMap.get(norm)).teamName;
        soldPrice = (catalogSale || soldMap.get(norm)).soldPrice;
      } else if ((player.catalogId != null && unsoldCatalogSet.has(Number(player.catalogId))) || unsoldSet.has(norm)) {
        status = "UNSOLD";
      } else if (idx === activeIdx && room.auctionStarted) {
        status = "LIVE";
      } else if (idx < activeIdx) {
        status = "COMPLETED";
      }

      const previousFranchise = room.edition === EDITIONS.IPL_2026_MINI
        ? null
        : (player.previousFranchise || getPreviousFranchise(player)?.previousFranchise || null);

      return {
        _id: player._id,
        name: playerName,
        role: player.role,
        country: player.country,
        basePrice: player.basePrice,
        setName: player.setName,
        setNumber: player.setNumber,
        ...(room.edition === EDITIONS.IPL_2026_MINI ? {
          catalogId: player.catalogId,
          serialNumber: player.serialNumber,
          setCode: player.setCode,
          firstName: player.firstName,
          surname: player.surname,
          stateAssociation: player.stateAssociation,
          dateOfBirth: player.dateOfBirth,
          age: player.age,
          specialism: player.specialism,
          battingStyle: player.battingStyle,
          bowlingStyle: player.bowlingStyle,
          testCaps: player.testCaps,
          odiCaps: player.odiCaps,
          t20Caps: player.t20Caps,
          ipl2025Team: player.ipl2025Team,
          ipl2025Matches: player.ipl2025Matches,
          classification: player.classification,
          reservePriceLakh: player.reservePriceLakh
        } : {}),
        auctionNumber: player.auctionNumber || (idx + 1),
        photoUrl: player.photoUrl || getPlayerPhoto(playerName),
        previousFranchise,
        status,
        winningTeam,
        soldPrice
      };
    });

    return res.json(pool);
  } catch (error) {
    console.error(`[getRoomPlayerPool] Error for room ${req.params.roomId || req.query.roomId}:`, error.message);
    const statusCode = /not found/i.test(error.message) ? 404 : 500;
    return res.status(statusCode).json({ message: error.message });
  }
};

function withSettlementLease(handler) {
  return async (req, res) => {
    const roomId = String(req.body?.roomId || "").trim().toUpperCase();
    if (!roomId) return handler(req, res);
    const result = await withRoomResolutionLease(roomId, () => handler(req, res));
    if (result === null) return res.status(409).json({ message: "Room resolution is already in progress." });
    return result;
  };
}

module.exports = {
  roomStates,
  getCurrentPlayer: exports.getCurrentPlayer,
  getCurrentSet: exports.getCurrentSet,
  getAuctionCounts: exports.getAuctionCounts,
  getRoomPlayerPool: exports.getRoomPlayerPool,
  nextSet: exports.nextSet,
  startNewAuction: exports.startNewAuction,
  markSold: withSettlementLease(exports.markSold),
  markUnsold: withSettlementLease(exports.markUnsold),
  forceUnsoldRecovery: exports.forceUnsoldRecovery,
  getAuctionMode: exports.getAuctionMode,
  claimTeam: exports.claimTeam,
  getRetentionLobby: exports.getRetentionLobby,
  autoBotRetention: exports.autoBotRetention,
  saveCustomRetention: exports.saveCustomRetention,
  confirmRetention: exports.confirmRetention,
  finalizeRetention: exports.finalizeRetention,
  submitRTMDecision: exports.submitRTMDecision,
  submitRTMCounterBid: exports.submitRTMCounterBid,
  submitRTMFinalDecision: exports.submitRTMFinalDecision,
  getRTMStatus: exports.getRTMStatus,
  checkRTMEligibility,
  executeRTMMatch,
  executeRTMDecline,
  getPreviousFranchise,
  getActivePlayer,
  advancePlayer,
  activateUnsoldRound,
  loadPlayers,
  formatActivePlayer
};
