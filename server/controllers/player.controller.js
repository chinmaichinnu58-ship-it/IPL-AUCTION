const Player = require("../models/Player");
const PlayerStats = require("../models/PlayerStats");
const CareerStats = require("../models/CareerStats");

function normalizePlayerName(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

exports.getPlayers = async (req, res) => {
  try {
    const [players, stats, careerRecords] = await Promise.all([
      Player.find().lean(),
      PlayerStats.find().lean(),
      CareerStats.find().lean()
    ]);

    // Map existing season-based player statistics
    const statsMap = new Map();

    stats.forEach((stat) => {
      statsMap.set(
        normalizePlayerName(stat.playerName),
        stat
      );
    });

    // Map career statistics
    const careerMap = new Map();

    careerRecords.forEach((career) => {
      careerMap.set(
        normalizePlayerName(career.playerName),
        career
      );
    });

    // Existing PlayerStats fields
    const statFields = [
      "matches",
      "runs",
      "highestScore",
      "average",
      "strikeRate",
      "fifties",
      "hundreds",
      "fours",
      "sixes",
      "wickets",
      "economy",
      "bowlingAverage",
      "bowlingStrikeRate",
      "maidens",
      "fourWicketHauls",
      "fiveWicketHauls",
      "catches",
      "stumpings"
    ];

    // CareerStats fields
    const careerFields = [
      "matches",
      "innings",
      "notOuts",
      "runs",
      "highestScore",
      "average",
      "strikeRate",
      "hundreds",
      "fifties",
      "fours",
      "sixes",
      "wickets",
      "economy",
      "bowlingAverage",
      "bowlingStrikeRate",
      "fourWicketHauls",
      "fiveWicketHauls",
      "catches",
      "stumpings",
      "seasonsPlayed",
      "statsSource",
      "statsVerification"
    ];

    const mergedPlayers = players.map((player) => {
      const key = normalizePlayerName(player.name);

      const playerStats = statsMap.get(key);
      const careerStats = careerMap.get(key);

      // Merge existing PlayerStats
      const mergedStats = {};

      statFields.forEach((field) => {
        const value = playerStats?.[field];

        mergedStats[field] =
          value === null ||
          value === undefined ||
          value === ""
            ? null
            : value;
      });

      // Merge CareerStats
      const mergedCareerStats = {};

      careerFields.forEach((field) => {
        const value = careerStats?.[field];

        mergedCareerStats[field] =
          value === null ||
          value === undefined ||
          value === ""
            ? null
            : value;
      });

      return {
        ...player,
        ...mergedStats,

        careerStats: careerStats
          ? mergedCareerStats
          : null
      };
    });

    res.status(200).json(mergedPlayers);

  } catch (error) {
    console.error("Error fetching players:", error);

    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};
