const mongoose = require("mongoose");

const ReleasedPlayerSchema = new mongoose.Schema({
  roomId: {
    type: String,
    required: true,
    index: true
  },
  name: {
    type: String,
    required: true
  },
  country: {
    type: String,
    default: "India"
  },
  role: {
    type: String,
    default: "BATTER"
  },
  basePrice: {
    type: Number,
    default: 200
  },
  photoUrl: {
    type: String,
    default: ""
  },
  setName: {
    type: String,
    default: "CR1"
  },
  setNumber: {
    type: Number,
    default: 0
  },
  auctionNumber: {
    type: Number,
    default: 1
  },
  cappedStatus: {
    type: String,
    default: "Capped"
  },
  previousFranchise: {
    type: String,
    default: ""
  },
  isCustomReleased: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
});

module.exports = mongoose.model("ReleasedPlayer", ReleasedPlayerSchema);
