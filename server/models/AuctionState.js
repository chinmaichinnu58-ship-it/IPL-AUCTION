const mongoose = require("mongoose");

const AuctionStateSchema = new mongoose.Schema({
  roomId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  stateRevision: { type: Number },
  lastResult: { type: mongoose.Schema.Types.Mixed, default: null },

  currentIndex: {
    type: Number,
    default: 0,
    min: 0
  },

  unsoldCurrentIndex: {
    type: Number,
    default: 0,
    min: 0
  },

  auctionStarted: {
    type: Boolean,
    default: false
  },
  currentBid: { type: Number, default: 0, min: 0 },
  leadingTeam: { type: String, default: "None" },
  activePlayerId: { type: String, default: null },
  bidOperationId: { type: String, default: null },
  timerStatus: { type: String, enum: ["ACTIVE", "EXPIRING", "RESOLVING", "RTM", "RESOLVED"], default: "RESOLVED" },
  thinkTimeUses: [{
    playerId: String,
    teamName: String,
    usedAt: Date
  }],
  deadlineAt: { type: Date, default: null },

  auctionType: {
    type: String,
    enum: ["mega", "mini"],
    default: "mega"
  },

  timerLimit: { 
    type: Number, 
    enum: [5, 6, 10], 
    default: 6 
  },
  nextTimerLimit: {
    type: Number,
    enum: [5, 6, 10],
    default: 6
  },
  timeLeft: {
    type: Number,
    default: 6
  },
  soldCount: { type: Number, default: 0, min: 0 },
  unsoldCount: { type: Number, default: 0, min: 0 },
  completionStage: { type: String, enum: ["NONE", "UNSOLD_OPEN", "UNSOLD_PAUSED", "UNSOLD_FINISHED", "COMPLETED"], default: "NONE" },

  isPaused: {
    type: Boolean,
    default: false
  },

  acceleratedMode: {
    type: Boolean,
    default: false
  },

  rtmState: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },

  // Server-authoritative Top 3 Franchise Spotlight session.
  pressConference: { type: mongoose.Schema.Types.Mixed, default: null },

  playerQueue: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: "Player"
  }],

  // Stable serials for the immutable JSON-backed 2026 catalog.
  catalogQueue: [{ type: Number }],

  unsoldPlayerIds: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: "UnsoldPlayer"
  }]
}, {
  timestamps: true
});

// Every persisted state mutation advances the room's synchronization revision.
AuctionStateSchema.pre(["updateOne", "findOneAndUpdate"], function () {
  const update = this.getUpdate() || {};
  update.$inc = { ...update.$inc, stateRevision: 1 };
  this.setUpdate(update);
});
AuctionStateSchema.pre("save", function () {
  if (this.isNew) this.stateRevision = 1;
  else this.$inc("stateRevision", 1);
});

module.exports = mongoose.model("AuctionState", AuctionStateSchema);
