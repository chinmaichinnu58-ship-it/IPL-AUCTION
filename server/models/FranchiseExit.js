const mongoose = require("mongoose");

const FranchiseExitSchema = new mongoose.Schema({
  roomId: { type: String, required: true, index: true },
  edition: { type: String, default: "2025-mega" },
  teamName: { type: String, required: true },
  attemptId: { type: String, required: true },
  status: {
    type: String,
    enum: ["EXIT_PENDING", "EXITED", "AUTO_COMPLETED", "HOST_COMPLETED"],
    default: "EXIT_PENDING",
    index: true
  },
  trigger: { type: String, enum: ["MANAGER", "AUTO_25", "HOST"], required: true },
  squadVersion: { type: Number, required: true },
  squadSnapshot: { type: [mongoose.Schema.Types.Mixed], required: true },
  analysis: { type: mongoose.Schema.Types.Mixed, default: null },
  provider: { type: String, default: null },
  model: { type: String, default: null },
  attemptCount: { type: Number, default: 0, min: 0 },
  nextRetryAt: { type: Date, default: null },
  lastErrorCode: { type: String, default: null },
  requestHash: { type: String, default: null },
  customAnalyses: { type: [mongoose.Schema.Types.Mixed], default: [] },
  attemptHistory: { type: [mongoose.Schema.Types.Mixed], default: [] },
  audit: { type: [mongoose.Schema.Types.Mixed], default: [] },
  completedAt: { type: Date, default: null }
}, { timestamps: true });

FranchiseExitSchema.index({ roomId: 1, teamName: 1 }, { unique: true });
FranchiseExitSchema.index({ status: 1, nextRetryAt: 1 });

module.exports = mongoose.models.FranchiseExit || mongoose.model("FranchiseExit", FranchiseExitSchema);
