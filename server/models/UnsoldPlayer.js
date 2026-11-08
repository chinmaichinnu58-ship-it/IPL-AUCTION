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
  recalled: { type: Boolean, default: false }
});

UnsoldPlayerSchema.index({ roomId: 1, recalled: 1, name: 1 });

module.exports = mongoose.model("UnsoldPlayer", UnsoldPlayerSchema);
