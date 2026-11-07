const mongoose = require("mongoose");

const CareerStatsSchema = new mongoose.Schema({
  playerName: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },

  matches: { type: Number, default: null },
  innings: { type: Number, default: null },
  notOuts: { type: Number, default: null },
  runs: { type: Number, default: null },
  highestScore: { type: Number, default: null },
  average: { type: Number, default: null },
  strikeRate: { type: Number, default: null },

  hundreds: { type: Number, default: null },
  fifties: { type: Number, default: null },
  fours: { type: Number, default: null },
  sixes: { type: Number, default: null },

  wickets: { type: Number, default: null },
  economy: { type: Number, default: null },
  bowlingAverage: { type: Number, default: null },
  bowlingStrikeRate: { type: Number, default: null },

  fourWicketHauls: { type: Number, default: null },
  fiveWicketHauls: { type: Number, default: null },

  catches: { type: Number, default: null },
  stumpings: { type: Number, default: null },

  seasonsPlayed: { type: Number, default: null },

  // Career statistics source information
  statsSource: {
    type: String,
    default: null
  },

  statsVerification: {
    type: String,
    default: null
  }
});

module.exports = mongoose.model("CareerStats", CareerStatsSchema);