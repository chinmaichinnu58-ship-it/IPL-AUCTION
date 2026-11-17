// Manual overall ratings only. No performance-based rating calculations.
const METHODOLOGY_VERSION = "manual-overall-v1.0";

function ratingBand(value) {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return "Unrated";
  const score = Number(value);
  if (score >= 90) return "Elite";
  if (score >= 80) return "Exceptional";
  if (score >= 70) return "Excellent";
  if (score >= 60) return "Very Good";
  if (score >= 50) return "Good";
  if (score >= 40) return "Average";
  if (score >= 30) return "Below Average";
  return "Developing";
}

function ratePlayer({ canonicalPlayerId, playerName, role, statistics = {}, overall }) {
  const hasManualScore = overall != null && overall !== "" && Number.isFinite(Number(overall));
  const score = hasManualScore && Number(overall) >= 0 && Number(overall) <= 100
    ? Number(overall)
    : null;
  const rated = score !== null;
  return {
    canonicalPlayerId,
    playerName,
    role: role || null,
    methodologyVersion: METHODOLOGY_VERSION,
    status: rated ? "MANUAL" : "UNRATED",
    dataConfidence: rated ? "MANUAL" : "UNRATED",
    ratings: { overall: score },
    statistics
  };
}

module.exports = { METHODOLOGY_VERSION, ratingBand, ratePlayer };
