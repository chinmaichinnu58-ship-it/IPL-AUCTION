const mongoose = require("mongoose");

const AIBotManagerSchema = new mongoose.Schema({
  roomId: { type: String, required: true, index: true },
  teamName: { type: String, required: true },
  strategy: { type: String, enum: ["CSK_BALANCED", "MI_AGGRESSIVE", "RCB_BATTER_FOCUS", "KKR_SPIN_FOCUS", "DC_PACE_FOCUS", "PBKS_POWER_BATTING", "RR_BUDGET", "SRH_BOWLING_DEPTH", "GT_BALANCED_VALUE", "LSG_OVERSEAS_SCOUT"], required: true },
  assignedAt: { type: Date, default: Date.now },
  assessment: { type: mongoose.Schema.Types.Mixed, default: null },
  targets: { type: [mongoose.Schema.Types.Mixed], default: [] },
  decisions: { type: [mongoose.Schema.Types.Mixed], default: [] },
  retentionStatus: { type: String, enum: ["NOT_APPLICABLE", "PENDING", "PROCESSING", "COMPLETED", "FAILED"], default: "PENDING" },
  retentionCompletedAt: { type: Date, default: null },
  retentionErrorCode: { type: String, default: null }
}, { timestamps: true });

AIBotManagerSchema.index({ roomId: 1, teamName: 1 }, { unique: true });

module.exports = mongoose.model("AIBotManager", AIBotManagerSchema);
