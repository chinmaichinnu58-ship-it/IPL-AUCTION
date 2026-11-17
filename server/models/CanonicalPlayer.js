const mongoose = require("mongoose");

const CanonicalPlayerSchema = new mongoose.Schema({
  canonicalPlayerId: { type: String, required: true, unique: true, index: true },
  canonicalName: { type: String, required: true },
  normalisedName: { type: String, required: true, index: true },
  aliases: { type: [String], default: [] },
  country: { type: String, default: null },
  role: { type: String, default: null },
  dateOfBirth: { type: String, default: null },
  confidence: { type: String, enum: ["SOURCE_MATCH", "REVIEWED_ALIAS", "LOW"], required: true },
  sourceLinks: { type: [mongoose.Schema.Types.Mixed], default: [] },
  reviewFlags: { type: [String], default: [] }
}, { timestamps: true });

module.exports = mongoose.model("CanonicalPlayer", CanonicalPlayerSchema);
