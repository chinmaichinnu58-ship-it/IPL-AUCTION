const mongoose = require("mongoose");

const AuctionRoomSchema = new mongoose.Schema({
  roomCode: {
    type: String,
    unique: true
  },

  roomName: String,

  auctionType: String, // 2025-mega, 2026-mini

  // Absent on historical rooms; resolveEdition() preserves their legacy behavior.
  edition: {
    type: String,
    enum: ["2025-mega", "2026-mini"],
    default: undefined
  },

  miniPursePolicy: {
    type: String,
    enum: ["125cr-minus-retained"],
    default: undefined
  },

  host: String,

  teams: [
    {
      teamName: String,
      userType: String,
      userId: String,
      sessionToken: String,
      aiBot: { type: Boolean, default: false },
      aiStrategy: { type: String, default: null }
    }
  ],

  // Retention system
  retentionMode: {
    type: String,
    enum: ["OFFICIAL_2025", "CUSTOM_2024", null],
    default: null
  },

  retentionStatus: {
    type: String,
    enum: ["NOT_STARTED", "IN_PROGRESS", "ALL_CONFIRMED", "FINALIZED"],
    default: "NOT_STARTED"
  },

  retentionFinalized: {
    type: Boolean,
    default: false
  },

  retentionFinalizedAt: {
    type: Date,
    default: null
  },
  retentionRevision: { type: Number, default: 0 },

  currentSet: Number,

  currentPlayer: String,

  auctionStatus: {
    type: String,
    default: "WAITING"
  },
  completedAt: { type: Date, default: null },
  aiAssignmentsLocked: { type: Boolean, default: false },

  tradeWindowOpen: { type: Boolean, default: true },
  allowCashTrades: { type: Boolean, default: false },

  soldPlayers: [],

  unsoldPlayers: [],

  createdAt: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model("AuctionRoom", AuctionRoomSchema);
