const SoldPlayer = require("../models/SoldPlayer");

exports.getSoldPlayers = async (req, res) => {
  try {
    const soldPlayers = await SoldPlayer.find();

    res.json(soldPlayers);
  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
};