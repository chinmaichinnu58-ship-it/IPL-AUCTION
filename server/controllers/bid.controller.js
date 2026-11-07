const Bid = require("../models/Bid");
const SoldPlayer = require("../models/SoldPlayer");
const Team = require("../models/Team");
const Player = require("../models/Player");

exports.placeBid = async (req, res) => {
  try {
    const { roomId, playerName, teamName, amount } = req.body;

    if (!roomId || !playerName || !teamName || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      return res.status(400).json({
        message: "Valid roomId, playerName, teamName and amount are required",
      });
    }

    const bidAmount = Number(amount);

    const team = await Team.findOne({ teamName, roomId });

    if (!team) {
      return res.status(404).json({
        message: "Team not found in this room",
      });
    }

    if (team.purse < bidAmount) {
      return res.status(400).json({
        message: "Insufficient purse balance",
      });
    }

    const alreadySold = await SoldPlayer.findOne({
      roomId,
      playerName,
    });

    if (alreadySold) {
      return res.status(400).json({
        message: "Player has already been sold in this room",
      });
    }

    const highestBid = await Bid.findOne({
      roomId,
      playerName,
    }).sort({ amount: -1, timestamp: -1 });

    if (highestBid && highestBid.teamName === teamName) {
      return res.status(400).json({
        message: "This team already has the highest bid",
      });
    }

    if (highestBid && bidAmount <= highestBid.amount) {
      return res.status(400).json({
        message: "Your bid must be higher than the current highest bid",
      });
    }

    const bid = await Bid.create({
      roomId,
      playerName,
      teamName,
      amount: bidAmount,
    });

    return res.status(201).json(bid);
  } catch (error) {
    console.error("Error placing bid:", error);
    return res.status(500).json({
      message: error.message,
    });
  }
};

exports.getBids = async (req, res) => {
  try {
    const { roomId, playerName } = req.query;

    if (!roomId) {
      return res.status(400).json({
        message: "roomId is required",
      });
    }

    const filter = { roomId };

    if (playerName) {
      filter.playerName = playerName;
    }

    const bids = await Bid.find(filter).sort({
      amount: -1,
      timestamp: -1,
    });

    return res.json(bids);
  } catch (error) {
    console.error("Error fetching bids:", error);
    return res.status(500).json({
      message: error.message,
    });
  }
};

exports.getWinner = async (req, res) => {
  try {
    const { playerName } = req.params;
    const { roomId } = req.query;

    if (!roomId) {
      return res.status(400).json({
        message: "roomId is required",
      });
    }

    const winner = await Bid.findOne({
      roomId,
      playerName,
    }).sort({ amount: -1, timestamp: -1 });

    if (!winner) {
      return res.status(404).json({
        message: "No bids found for this player in this room",
      });
    }

    return res.json(winner);
  } catch (error) {
    console.error("Error getting winner:", error);
    return res.status(500).json({
      message: error.message,
    });
  }
};

exports.sellPlayer = async (req, res) => {
  try {
    const { playerName } = req.params;
    const { roomId } = req.body;

    if (!roomId || !playerName) {
      return res.status(400).json({
        message: "roomId and playerName are required",
      });
    }

    const alreadySold = await SoldPlayer.findOne({
      roomId,
      playerName,
    });

    if (alreadySold) {
      return res.status(400).json({
        message: "Player has already been sold in this room",
      });
    }

    const winner = await Bid.findOne({
      roomId,
      playerName,
    }).sort({ amount: -1, timestamp: -1 });

    if (!winner) {
      return res.status(404).json({
        message: "No bids found for this player in this room",
      });
    }

    const team = await Team.findOne({
      teamName: winner.teamName,
      roomId,
    });

    if (!team) {
      return res.status(404).json({
        message: "Winning team not found in this room",
      });
    }

    const player = await Player.findOne({
      name: winner.playerName,
    });

    if (!player) {
      return res.status(404).json({
        message: "Player not found",
      });
    }

    if (team.purse < winner.amount) {
      return res.status(400).json({
        message: "Team does not have enough purse",
      });
    }

    if (team.squad.length >= team.maxSquadSize) {
      return res.status(400).json({
        message: "Squad is already full",
      });
    }

    const isOverseas = player.country !== "India";

    if (isOverseas && team.overseasCount >= 8) {
      return res.status(400).json({
        message: "Overseas player limit reached",
      });
    }

    team.purse -= winner.amount;

    team.squad.push({
      playerName: player.name,
      role: player.role,
      country: player.country,
      price: winner.amount,
    });

    if (isOverseas) {
      team.overseasCount += 1;
    } else {
      team.indianCount += 1;
    }

    await team.save();

    const soldPlayer = await SoldPlayer.create({
      roomId,
      playerName: player.name,
      teamName: winner.teamName,
      soldPrice: winner.amount,
    });

    return res.status(201).json({
      soldPlayer,
      updatedTeam: team,
    });
  } catch (error) {
    console.error("Error selling player:", error);
    return res.status(500).json({
      message: error.message,
    });
  }
};
