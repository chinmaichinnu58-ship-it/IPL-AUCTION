
const mongoose = require("mongoose");

const PlayerStatsSchema = new mongoose.Schema({
  playerName: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },

  // General statistics
  matches: { type: Number, default: null },

  // Batting statistics
  runs: { type: Number, default: null },
  highestScore: { type: Number, default: null },
  average: { type: Number, default: null },
  strikeRate: { type: Number, default: null },
  fifties: { type: Number, default: null },
  hundreds: { type: Number, default: null },
  fours: { type: Number, default: null },
  sixes: { type: Number, default: null },

  // Bowling statistics
  wickets: { type: Number, default: null },
  economy: { type: Number, default: null },
  bowlingAverage: { type: Number, default: null },
  bowlingStrikeRate: { type: Number, default: null },
  maidens: { type: Number, default: null },
  fourWicketHauls: { type: Number, default: null },
  fiveWicketHauls: { type: Number, default: null },

  // Fielding statistics
  catches: { type: Number, default: null },
  stumpings: { type: Number, default: null }
});

module.exports = mongoose.model("PlayerStats", PlayerStatsSchema);
