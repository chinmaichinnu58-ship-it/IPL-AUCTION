const AuctionRoom = require("../models/AuctionRoom");

exports.createRoom = async (req, res) => {
  try {
    const room = await AuctionRoom.create(req.body);

    res.status(201).json(room);
  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
};