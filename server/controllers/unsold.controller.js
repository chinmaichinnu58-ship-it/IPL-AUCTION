const UnsoldPlayer = require("../models/UnsoldPlayer");
const Player = require("../models/Player");

exports.addUnsoldPlayer =
  async (req, res) => {
    try {
      const { playerName } =
        req.body;

      const player =
        await Player.findOne({
          name: playerName
        });

      if (!player) {
        return res.status(404).json({
          message:
            "Player not found"
        });
      }

      const unsoldPlayer =
        await UnsoldPlayer.create({
          playerName:
            player.name,

          country:
            player.country,

          role:
            player.role,

          basePrice:
            player.basePrice,

          setName:
            player.setName
        });

      res.status(201).json(
        unsoldPlayer
      );
    } catch (error) {
      res.status(500).json({
        message:
          error.message
      });
    }
  };

exports.getUnsoldPlayers =
  async (req, res) => {
    try {
      const players =
        await UnsoldPlayer.find()
          .sort({
            unsoldAt: -1
          });

      res.json(players);
    } catch (error) {
      res.status(500).json({
        message:
          error.message
      });
    }
  };