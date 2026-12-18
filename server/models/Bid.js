const mongoose = require("mongoose");

const BidSchema = new mongoose.Schema({
  // 🔥 NEW: Lock this bid history to a specific room
  roomId: {
    type: String,
    required: true
  },
  playerName: String,
  playerId: String,
  operationId: String,
  teamName: String,
  amount: Number,
  timestamp: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model("Bid", BidSchema);
