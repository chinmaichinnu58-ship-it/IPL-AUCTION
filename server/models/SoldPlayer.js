const mongoose = require("mongoose");

const SoldPlayerSchema = new mongoose.Schema({
  roomId: {
    type: String,
    required: true,
    index: true
  },

  playerName: {
    type: String,
    required: true
  },

  edition: { type: String, enum: ["2025-mega", "2026-mini"], default: undefined },
  catalogId: { type: Number, default: null },

  teamName: {
    type: String,
    required: true
  },

  soldPrice: {
    type: Number,
    required: true,
    min: 0
  },

  soldAt: {
    type: Date,
    default: Date.now
  },

  isRtm: {
    type: Boolean,
    default: false
  },

  matchedFromTeam: {
    type: String,
    default: null
  }
});

SoldPlayerSchema.index(
  { roomId: 1, catalogId: 1 },
  { unique: true, partialFilterExpression: { catalogId: { $type: "number" } } }
);

module.exports = mongoose.model("SoldPlayer", SoldPlayerSchema);
