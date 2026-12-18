const mongoose = require("mongoose");

const RetentionPlayerSchema = new mongoose.Schema(
  {
    playerId: String,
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
      playerId: String,
      playerName: String,
      photoUrl: String,
      role: String,
      primaryRole: String,
      secondaryRole: String,
      country: String,
      countryCode: String,
      isOverseas: { type: Boolean, default: undefined },
      isWicketkeeper: { type: Boolean, default: undefined },
      battingStyle: String,
      bowlingStyle: String,
      classificationSource: String,
      dateOfBirth: Date,
      age: Number,
      cappedStatus: String,
      testCaps: Number,
      odiCaps: Number,
      t20Caps: Number,
      ipl2025Matches: Number,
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

  // Season leadership is separate from the editable match-day XI captain.
  // Keeping a history on the room-scoped team preserves past auction seasons.
  seasonCaptain: { type: mongoose.Schema.Types.Mixed, default: null },
  seasonCaptainHistory: { type: [mongoose.Schema.Types.Mixed], default: [] },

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
  lineupPlayerIds: { type: mongoose.Schema.Types.Mixed, default: null },
  wicketKeeper: { type: String, default: "" },
  captain: { type: String, default: "" },
  viceCaptain: { type: String, default: "" },
  battingOrder: { type: [String], default: [] },
  bowlingOptions: { type: [String], default: [] },
  impactPlayer: { type: String, default: "" },
  impactReplaces: { type: String, default: "" },
  impactRules: {
    maxOverseasPlayers: { type: Number, default: 4, min: 0, max: 4 }
  },
  exitStatus: {
    type: String,
    enum: ["ACTIVE", "EXIT_PENDING", "EXITED", "AUTO_COMPLETED", "HOST_COMPLETED"],
    default: "ACTIVE",
    index: true
  },
  exitAttemptId: { type: String, default: null },
  exitTrigger: { type: String, enum: ["MANAGER", "AUTO_25", "HOST", null], default: null },
  exitSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
  exitAnalysis: { type: mongoose.Schema.Types.Mixed, default: null },
  squadStrength: { type: Number, min: 0, max: 10, default: null },
  customLineup: { type: mongoose.Schema.Types.Mixed, default: null },
  customLineupAnalysis: { type: mongoose.Schema.Types.Mixed, default: null },
  lockedImpactAnalysis: { type: mongoose.Schema.Types.Mixed, default: null },
  lineupVersions: { type: [mongoose.Schema.Types.Mixed], default: [] },
  lockedLineupVersion: { type: Number, default: null },
  finalImpactPlayerId: { type: String, default: null },
  exitAudit: { type: [mongoose.Schema.Types.Mixed], default: [] },
  bidRevision: { type: Number, default: 0 }
});

TeamSchema.index(
  { roomId: 1, teamName: 1 },
  { unique: true }
);

module.exports = mongoose.model("Team", TeamSchema);
