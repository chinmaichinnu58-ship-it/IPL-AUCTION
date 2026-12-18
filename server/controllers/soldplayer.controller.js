const SoldPlayer = require("../models/SoldPlayer");

exports.getSoldPlayers = async (req, res) => {
  try {
    const query = req.query || {};
    const paginated = query.page !== undefined || query.limit !== undefined;
    if (paginated) {
      const page = Number(query.page ?? 1);
      const limit = Number(query.limit ?? 100);
      if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 250 ||
        !Number.isSafeInteger((page - 1) * limit)) {
        return res.status(400).json({ message: "Page must be positive and limit must be between 1 and 250." });
      }
      const filter = query.roomId ? { roomId: String(query.roomId).trim().toUpperCase() } : {};
      const [soldPlayers, total] = await Promise.all([
        SoldPlayer.find(filter).sort({ _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
        SoldPlayer.countDocuments(filter)
      ]);
      res.set("X-Total-Count", String(total));
      res.set("X-Page", String(page));
      return res.json(soldPlayers);
    }
    const soldPlayers = await SoldPlayer.find();

    res.json(soldPlayers);
  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
};
