const mongoose = require('mongoose');

const TradeSchema = new mongoose.Schema({
  roomId: { type: String, required: true, index: true },
  fromTeam: { type: String, required: true, index: true },
  toTeam: { type: String, required: true, index: true },
  offeredPlayers: { type: [String], default: [] },
  requestedPlayers: { type: [String], default: [] },
  identityVersion: { type: Number, default: undefined },
  offeredPlayerNames: { type: [String], default: undefined },
  requestedPlayerNames: { type: [String], default: undefined },
  // Rupees transferred from the proposing team to the receiving team.
  cashFromSender: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ['pending', 'accepted', 'rejected', 'cancelled'], default: 'pending', index: true },
  createdAt: { type: Date, default: Date.now },
  respondedAt: Date
}, { minimize: false });

TradeSchema.index({ roomId: 1, status: 1, createdAt: -1 });
module.exports = mongoose.models.Trade || mongoose.model('Trade', TradeSchema);
