const mongoose = require("mongoose");

const RetentionPlayerSchema = new mongoose.Schema(
  {
    playerName: { type: String, required: true },
    country: String,
    role: String,
    cappedStatus: String,
    photoUrl: String,

    // Historical price is for display only.
    historicalRetentionPrice: Number,

    // Actual simulator purse deduction.
    simulatorRetentionPrice: Number,

    // Source salary for the supplied 2026 retained roster, in INR crore.
    salaryCrores: Number,

    retentionOrder: Number
  },
  { _id: false }
);

const TeamSchema = new mongoose.Schema({
  edition: { type: String, enum: ["2025-mega", "2026-mini"], default: undefined },
  roomId: {
    type: String,
    required: true
  },

  teamName: {
    type: String,
    required: true
  },

  purse: {
    type: Number,
    default: 1200000000
  },

  maxSquadSize: {
    type: Number,
    default: 25
  },

  retainedPlayers: [
    {
      type: String
    }
  ],

  squad: [
    {
      playerName: String,
      role: String,
      country: String,
      price: Number
    }
  ],

  // Retention system
  retentionSelection: {
    type: [RetentionPlayerSchema],
    default: []
  },

  retentionConfirmed: {
    type: Boolean,
    default: false
  },

  retentionConfirmedAt: {
    type: Date,
    default: null
  },

  retentionCost: {
    type: Number,
    default: 0
  },

  rtmCardsRemaining: {
    type: Number,
    default: 6
  },

  overseasCount: {
    type: Number,
    default: 0
  },

  indianCount: {
    type: Number,
    default: 0
  },
  playingXI: { type: [String], default: [] },
  wicketKeeper: { type: String, default: "" },
  captain: { type: String, default: "" },
  viceCaptain: { type: String, default: "" },
  battingOrder: { type: [String], default: [] },
  bowlingOptions: { type: [String], default: [] },
  impactPlayer: { type: String, default: "" },
  impactReplaces: { type: String, default: "" },
  impactRules: {
    maxOverseasPlayers: { type: Number, default: 4, min: 0, max: 4 }
  }
});

TeamSchema.index(
  { roomId: 1, teamName: 1 },
  { unique: true }
);

module.exports = mongoose.model("Team", TeamSchema);
