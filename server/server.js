require("dotenv").config();

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const mongoose = require("mongoose");
const path = require("path");

const auctionRoutes = require("./routes/auction.routes");
const teamRoutes = require("./routes/team.routes");
const playerRoutes = require("./routes/player.routes");
const reportRoutes = require("./routes/report.routes");
const tradeRoutes = require("./routes/trade.routes");
const { roomStates } = require("./controllers/auction.controller"); 
const AuctionState = require("./models/AuctionState");
const SoldPlayer = require("./models/SoldPlayer");
const UnsoldPlayer = require("./models/UnsoldPlayer");
const { isValidRoomSession } = require("./services/sessionAuth");
const { RoomConnectionTracker } = require("./services/roomConnectionTracker");

const app = express();
const analysisRoutes = require('./routes/analysis.routes');


app.use(cors());
app.use(express.json());

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*"
  }
});

app.set("io", io);

const activeIntervals = {};
const transitionedPlayers = {};
const roomConnections = new RoomConnectionTracker();

function publishRoomConnections(roomId) {
  const room = roomStates[roomId];
  const connectionSnapshot = roomConnections.snapshot(roomId);
  if (room) {
    room.connectedManagers = connectionSnapshot.connectedList;
    room.hostOnline = connectionSnapshot.hostOnline;
  }
  io.to(roomId).emit("activeManagersUpdate", connectionSnapshot);
}

function removeRoomConnection(socket) {
  const { roomId, teamName } = socket;
  if (!roomId || !teamName) return;
  roomConnections.leave(roomId, teamName, socket.id);
  publishRoomConnections(roomId);
  socket.leave(roomId);
  socket.leave(`${roomId}:TEAM:${teamName}`);
  socket.roomId = undefined;
  socket.teamName = undefined;
};

function stopServerTimer(roomId) {
  if (activeIntervals[roomId]) {
    clearInterval(activeIntervals[roomId]);
    delete activeIntervals[roomId];
  }
}

function startServerTimer(roomId) {
  stopServerTimer(roomId);

  activeIntervals[roomId] = setInterval(() => {
    const room = roomStates[roomId];
    if (!room) {
      stopServerTimer(roomId);
      return;
    }

    if (room.isPaused) {
      io.to(roomId).emit("timerTick", {
        timeLeft: room.timeLeft,
        isPaused: true,
        currentBid: room.currentBid,
        leadingTeam: room.leadingTeam
      });
      return;
    }

    if (room.timeLeft > 0) {
      room.timeLeft--;
      io.to(roomId).emit("timerTick", {
        timeLeft: room.timeLeft,
        isPaused: false,
        currentBid: room.currentBid,
        leadingTeam: room.leadingTeam
      });
    } else {
      stopServerTimer(roomId);
      io.to(roomId).emit("timerExpired", { roomId });
    }
  }, 1000);
}

io.on("connection", (socket) => {
  console.log("Player connected via Socket:", socket.id);

  socket.on("joinRoom", async (data, callback) => {
    const roomId = String(typeof data === "string" ? data : data?.roomId || "").trim().toUpperCase();
    const teamName = String(data?.teamName || "").trim().toUpperCase();
    const managerName = String(data?.managerName || "").trim();
    const token = String(data?.sessionToken || "");
    const membership = await isValidRoomSession(roomId, teamName, managerName, token).catch(() => null);
    if (!membership) {
      const error = { success: false, message: "A valid room session is required to join live updates." };
      if (typeof callback === "function") callback(error);
      socket.emit("roomAccessDenied", error);
      return;
    }
    removeRoomConnection(socket);
    const isHost = membership.userType === "HOST";

    socket.join(roomId);
    // Keep the shared auction room and add a private room for this franchise.
    // The team name comes from the authenticated room membership above.
    socket.join(`${roomId}:TEAM:${teamName}`);
    socket.roomId = roomId;
    socket.teamName = teamName;
    socket.isHost = isHost;
    socket.managerName = membership.managerName;
    socket.userType = membership.userType;

    if (!roomStates[roomId]) {
      roomStates[roomId] = { 
        players: [], 
        currentIndex: 0, 
        acceleratedMode: false, 
        claimedTeams: [],
        timeLeft: 5,
        timerLimit: 5,
        isPaused: false, 
        currentBid: 0, 
        leadingTeam: "None", 
        connectedManagers: [], 
        auctionStarted: false, 
        hostOnline: false,
        soldCount: 0,    // Server-authoritative auction counters
        unsoldCount: 0
      };
    }

    if (isHost) {
      roomStates[roomId].hostOnline = true;
    }

    // Keep a distinct socket set per franchise. An old socket disconnecting
    // after reconnection must not mark the new connection offline.
    roomConnections.join(roomId, teamName, membership.userType, socket.id);
    publishRoomConnections(roomId);

    Promise.all([
      SoldPlayer.countDocuments({ roomId }),
      UnsoldPlayer.countDocuments({ roomId, recalled: { $ne: true } })
    ]).then(([soldCount, unsoldCount]) => {
      const room = roomStates[roomId];
      if (!room) return;
      room.soldCount = soldCount;
      room.unsoldCount = unsoldCount;
      AuctionState.updateOne({ roomId }, { $set: { soldCount, unsoldCount } }, { upsert: true }).catch(() => {});
      const sync = {
        auctionStarted: room.auctionStarted,
        soldCount,
        unsoldCount,
        timerLimit: room.timerLimit === 10 ? 10 : 5,
        timeLeft: room.timeLeft
      };
      if (typeof callback === "function") callback(sync);
      socket.emit("timerConfig", sync);
      socket.emit("auctionCounts", { soldCount, unsoldCount });
    }).catch(err => console.error("Could not sync auction counters:", err.message));

    if (roomStates[roomId].auctionStarted) {
      socket.emit("auctionStartedGlobally");
    }
    
    if (roomStates[roomId].players.length > 0 && roomStates[roomId].auctionStarted && !roomStates[roomId].isPaused && !activeIntervals[roomId]) {
      startServerTimer(roomId);
    }
  });

  socket.on("hostStartedAuction", async (roomId) => {
    if (roomStates[roomId]) {
      roomStates[roomId].timerLimit = roomStates[roomId].timerLimit === 5 ? 5 : 10;
      roomStates[roomId].timeLeft = roomStates[roomId].timerLimit;
      roomStates[roomId].isPaused = false;
      roomStates[roomId].auctionStarted = true; 
      startServerTimer(roomId);
    }
    
    try {
      await AuctionState.updateOne({ roomId }, { auctionStarted: true }, { upsert: true });
    } catch(err) { 
      console.error(err); 
    }

    socket.to(roomId).emit("auctionStartedGlobally"); 
  });

  socket.on("bidMade", (data) => {
    const { roomId, newBid, teamName } = data; 
    const room = roomStates[roomId];

    if (room && !room.isPaused) {
      if (newBid <= room.currentBid) return;

      room.currentBid = newBid;
      room.leadingTeam = teamName;
      room.timerLimit = room.timerLimit === 5 ? 5 : 10;
      room.timeLeft = room.timerLimit;

      io.to(roomId).emit("updateAuction", {
        newBid: room.currentBid,
        teamName: room.leadingTeam,
        timeLeft: room.timeLeft
      });

      startServerTimer(roomId);
    }
  });

  socket.on("togglePauseRoom", ({ roomId, pauseState }) => {
    const room = roomStates[roomId];
    if (room) {
      room.isPaused = pauseState;
      io.to(roomId).emit("pauseStateChanged", { isPaused: room.isPaused });
      if (!pauseState) {
        startServerTimer(roomId);
      } else {
        stopServerTimer(roomId);
      }
    }
  });

  socket.on("triggerBanner", (data = {}) => {
    const { roomId } = data;
    const room = roomId && roomStates[roomId];
    if (!room) return;

    // Banner relays carry identity, chat, and UI sync events. They must never
    // pause the auction clock. Only togglePauseRoom controls pause state.
    if (data.syncTimerLimit) {
      const requestedLimit = Number(data.syncTimerLimit.limit);
      room.timerLimit = requestedLimit === 5 ? 5 : 10;
      room.timeLeft = room.timerLimit;
      AuctionState.updateOne({ roomId }, { $set: { timerLimit: room.timerLimit } }, { upsert: true }).catch(() => {});
      if (room.auctionStarted && !room.isPaused) startServerTimer(roomId);
    }

    io.to(roomId).emit("showBanner", data);
    if (data.syncTimerLimit && room.auctionStarted) {
      io.to(roomId).emit("timerTick", {
        timeLeft: room.timeLeft,
        timerLimit: room.timerLimit,
        isPaused: room.isPaused,
        currentBid: room.currentBid,
        leadingTeam: room.leadingTeam
      });
    }
  });

  socket.on("playerSold", (data) => {
    const { roomId, isSold, playerId } = data;
    if (roomId && roomStates[roomId]) {
      if (!transitionedPlayers[roomId]) transitionedPlayers[roomId] = new Set();
      if (playerId && transitionedPlayers[roomId].has(String(playerId))) return;
      if (playerId) transitionedPlayers[roomId].add(String(playerId));
      roomStates[roomId].currentBid = 0;
      roomStates[roomId].leadingTeam = "None";
      roomStates[roomId].timerLimit = roomStates[roomId].timerLimit === 5 ? 5 : 10;
      roomStates[roomId].timeLeft = roomStates[roomId].timerLimit;

      // Counts are derived from persisted adjudication records, not incremented
      // from this socket event (which may be retried or emitted more than once).
      Promise.all([
        SoldPlayer.countDocuments({ roomId }),
        UnsoldPlayer.countDocuments({ roomId, recalled: { $ne: true } })
      ]).then(([soldCount, unsoldCount]) => {
        const room = roomStates[roomId];
        if (!room) return;
        room.soldCount = soldCount;
        room.unsoldCount = unsoldCount;
        AuctionState.updateOne({ roomId }, { $set: { soldCount, unsoldCount } }, { upsert: true }).catch(() => {});
        io.to(roomId).emit("auctionAdvanced", { ...data, soldCount, unsoldCount });
      }).catch(err => console.error("Could not publish auction counts:", err.message));

      // 🔥 DYNAMIC DELAY: 10 seconds for Sold Anthem, 3.5 seconds for Unsold fast-forward
      const transitionDelay = isSold ? 10000 : 3500;

      setTimeout(() => {
        if (roomStates[roomId]) {
          roomStates[roomId].isPaused = false;
          startServerTimer(roomId);
        }
      }, transitionDelay); 
    }
  });

  socket.on("disconnect", () => {
    removeRoomConnection(socket);
    console.log("Player disconnected:", socket.id);
  });
});

app.use("/api", auctionRoutes);
app.use("/api/teams", teamRoutes);
app.use("/api/players", playerRoutes);
app.use("/api/report", reportRoutes);
app.use("/api/trades", tradeRoutes);
app.use('/api/analysis', analysisRoutes);


app.use(express.static(path.join(__dirname, "../client/dist")));

app.use((req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(__dirname, "../client/dist/index.html"));
});

console.log("Connecting to MongoDB Atlas...");
mongoose
  .connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 })
  .then(() => {
    console.log("✅ MongoDB Atlas Connected Successfully!");
    server.listen(process.env.PORT || 5000, () => {
      console.log(`🚀 Master Authoritative Server active on port ${process.env.PORT || 5000}`);
    });
  })
  .catch((err) => console.error("❌ MongoDB Connection Error:", err));
