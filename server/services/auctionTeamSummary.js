const AUCTION_TEAM_SUMMARY_SELECT = [
  "edition",
  "teamName",
  "purse",
  "squad.playerId",
  "squad.isOverseas",
  "squad.playerName",
  "squad.role",
  "squad.country",
  "squad.price",
  "retainedPlayers",
  "retentionSelection.playerName",
  "retentionSelection.role",
  "retentionSelection.country",
  "retentionSelection.simulatorRetentionPrice",
  "seasonCaptain",
  "rtmCardsRemaining",
  "overseasCount",
  "indianCount"
].join(" ");

function toAuctionTeamSummary(team) {
  if (!team) return null;

  return {
    _id: team._id,
    edition: team.edition,
    teamName: team.teamName,
    purse: team.purse,
    squad: Array.isArray(team.squad) ? team.squad : [],
    retainedPlayers: Array.isArray(team.retainedPlayers) ? team.retainedPlayers : [],
    retentionSelection: Array.isArray(team.retentionSelection) ? team.retentionSelection : [],
    seasonCaptain: team.seasonCaptain || null,
    rtmCardsRemaining: team.rtmCardsRemaining,
    overseasCount: team.overseasCount,
    indianCount: team.indianCount
  };
}

module.exports = { AUCTION_TEAM_SUMMARY_SELECT, toAuctionTeamSummary };
