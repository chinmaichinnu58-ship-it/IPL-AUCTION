const mongoose = require("mongoose");

const PlayerSchema = new mongoose.Schema({
  name: String,
  country: String,
  role: String,
  basePrice: Number,

  // Player profile
  dateOfBirth: Date,
  photoUrl: {
    type: String,
    default: ""
  },

  setName: String,
  setNumber: Number,
  auctionNumber: Number,

  cappedStatus: String
});

module.exports = mongoose.model(
  "Player",
  PlayerSchema
);
