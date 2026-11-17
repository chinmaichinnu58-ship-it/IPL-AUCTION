const mongoose = require("mongoose");

const GlobalT20RatingSchema = new mongoose.Schema({
  canonicalPlayerId: { type: String, required: true, unique: true, index: true },
  playerName: { type: String, required: true },
  role: String,
  methodologyVersion: { type: String, required: true },
  status: { type: String, enum: ["VERIFIED", "PROVISIONAL"], required: true },
  dataConfidence: { type: String, enum: ["HIGH", "MODERATE", "LOW"], required: true },
  coverage: { type: mongoose.Schema.Types.Mixed, required: true },
  statistics: { type: mongoose.Schema.Types.Mixed, default: null },
  ratings: { type: mongoose.Schema.Types.Mixed, required: true },
  sources: { type: [mongoose.Schema.Types.Mixed], default: [] },
  lastCalculatedAt: { type: Date, default: Date.now }
}, { timestamps: true });

GlobalT20RatingSchema.index({ methodologyVersion: 1, status: 1 });
module.exports = mongoose.model("GlobalT20Rating", GlobalT20RatingSchema);
