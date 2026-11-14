const mongoose = require("mongoose");

const UnsoldPlayerSchema = new mongoose.Schema({
  // 🔥 NEW: Lock this unsold player to a specific room
  roomId: {
    type: String,
    required: true
  },
  name: String,
  role: String,
  country: String,
  basePrice: Number,
  setName: String,
  setNumber: Number,
  edition: { type: String, enum: ["2025-mega", "2026-mini"], default: undefined },
  catalogId: { type: Number, default: null },
  catalogSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
  recalled: { type: Boolean, default: false }
});

UnsoldPlayerSchema.index({ roomId: 1, recalled: 1, name: 1 });
UnsoldPlayerSchema.index(
  { roomId: 1, catalogId: 1 },
  { unique: true, partialFilterExpression: { catalogId: { $type: "number" } } }
);

module.exports = mongoose.model("UnsoldPlayer", UnsoldPlayerSchema);
