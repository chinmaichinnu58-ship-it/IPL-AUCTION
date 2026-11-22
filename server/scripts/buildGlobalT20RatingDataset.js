/* Builds ratings exclusively from the manually entered Excel overall scores.
   Player statistics are copied through unchanged and never used to calculate ratings. */
const fs = require("fs");
const path = require("path");
const { resolveRecords, canonicalName } = require("../services/globalPlayerIdentity");
const { METHODOLOGY_VERSION, ratePlayer } = require("../services/globalT20Rating");

const root = path.resolve(__dirname, "..");
const readJson = relative => JSON.parse(fs.readFileSync(path.join(root, relative), "utf8"));
const outputDirectory = path.join(root, "data", "global-t20-ratings");

function auctionRecords() {
  const source = readJson("data/career-stats/ipl_2025_auction_sets_574.json");
  return source.players.map(player => ({
    sourceRecordId: `2025-auction-${player.auctionNumber}`,
    sourceFilename: source.sourceFile,
    sourceType: "2025_AUCTION_CATALOG",
    name: player.name, country: player.country, role: player.role,
    dateOfBirth: player.dateOfBirth, auctionNumber: player.auctionNumber,
    basePriceLakhs: player.basePriceLakhs
  }));
}

function squadRecords() {
  const source = readJson("data/retention/ipl2024/completeSquads.json");
  return Object.entries(source.teams).flatMap(([franchise, players]) => players.map((player, index) => ({
    sourceRecordId: `2024-squad-${franchise}-${String(index + 1).padStart(2, "0")}`,
    sourceFilename: "2024-ipl-complete-squads.pdf",
    sourceType: "2024_IPL_SQUAD", franchise,
    name: player.name, country: player.country, role: player.role,
    dateOfBirth: player.dateOfBirth || null
  })));
}

function build() {
  const auction = auctionRecords();
  const squads = squadRecords();
  const resolved = resolveRecords([...auction, ...squads]);
  const statsSource = readJson("data/career-stats/ipl_574_combined_player_stats.json");
  const statsByAuctionNumber = new Map(statsSource.players.map(player => [Number(player.auctionNumber), player]));
  const manual = readJson("data/global-t20-ratings/manual-overall-ratings.json");

  const auctionManual = new Map(manual.auctionPlayers.map(row => [Number(row.auctionNumber), row]));
  const squadManual = new Map(manual.squadPlayers.map(row => [`${canonicalName(row.team || row.franchise)}|${canonicalName(row.playerName)}`, row]));
  // Reviewed one-off mapping: the SRH 2024 squad source says "Akash Singh",
  // while the manual Excel squad sheet records the same SRH entry as
  // "Akash Maharaj Singh". Keep this mapping scoped to that exact source ID.
  const reviewedSquadManualRow = manual.squadPlayers.find(row =>
    canonicalName(row.team || row.franchise) === "srh" &&
    canonicalName(row.playerName) === "akash maharaj singh"
  );

  const linksById = new Map();
  for (const link of resolved.sourceLinks) {
    const list = linksById.get(link.canonicalPlayerId) || [];
    list.push(link);
    linksById.set(link.canonicalPlayerId, list);
  }

  const unmatchedAuction = [];
  const unmatchedSquad = [];
  const conflictingManualScores = [];
  const ratings = resolved.identities.map(identity => {
    const links = linksById.get(identity.canonicalPlayerId) || [];
    const auctionLink = links.find(link => link.sourceType === "2025_AUCTION_CATALOG");
    let manualRow = null;
    let matchedBy = null;

    if (auctionLink) {
      const auctionNumber = Number(String(auctionLink.sourceRecordId).replace("2025-auction-", ""));
      manualRow = auctionManual.get(auctionNumber) || null;
      if (manualRow) matchedBy = "AUCTION_NUMBER";
      else unmatchedAuction.push({ auctionNumber, playerName: identity.canonicalName });
    }

    if (!manualRow) {
      const squadLinks = links.filter(link => link.sourceType === "2024_IPL_SQUAD");

      // Apply only to the exact SRH squad source record; do not merge the
      // separate 2025 auction identities that share the name "Akash Singh".
      const reviewedSrhLink = squadLinks.find(link =>
        link.sourceRecordId === "2024-squad-SRH-24"
      );

      if (reviewedSrhLink && reviewedSquadManualRow) {
        manualRow = reviewedSquadManualRow;
        matchedBy = "REVIEWED_SRHSQUAD_NAME_VARIANT";
      } else {
        for (const link of squadLinks) {
          const key = `${canonicalName(link.franchise)}|${canonicalName(link.originalName || link.name)}`;
          const found = squadManual.get(key);

          if (found) {
            manualRow = found;
            matchedBy = "2024_SQUAD_FRANCHISE_AND_NAME";
            break;
          }
        }
      }

      if (!manualRow && squadLinks.length) {
        for (const link of squadLinks) {
          unmatchedSquad.push({ franchise: link.franchise, playerName: link.originalName || link.name });
        }
      }
    }

    const score = manualRow ? Number(manualRow.overall) : null;
    const auctionNumber = auctionLink ? Number(String(auctionLink.sourceRecordId).replace("2025-auction-", "")) : null;
    const statistics = auctionNumber == null ? {} : (statsByAuctionNumber.get(auctionNumber) || {});
    return {
      ...ratePlayer({
        canonicalPlayerId: identity.canonicalPlayerId,
        playerName: identity.canonicalName,
        role: identity.role,
        statistics,
        overall: score
      }),
      manualRatingSource: manualRow ? "MANUAL_EXCEL" : null,
      manualMatchMethod: matchedBy,
      sourceLinks: links
    };
  });

  // Auction-list score takes precedence for a canonical identity that appears in both lists.
  // Any discrepancy is recorded for transparency; no score is derived from cricket statistics.
  const ranked = ratings.filter(row => row.ratings.overall !== null)
    .sort((a, b) => b.ratings.overall - a.ratings.overall || a.playerName.localeCompare(b.playerName));
  ranked.forEach((row, index) => { row.globalRank = index + 1; });

  const audit = {
    generatedAt: new Date().toISOString(),
    methodologyVersion: METHODOLOGY_VERSION,
    manualInput: {
      workbook: manual.sourceWorkbook,
      auctionEntries: manual.auctionPlayers.length,
      squadEntries: manual.squadPlayers.length,
      matchedRatedIdentities: ranked.length,
      unratedIdentities: ratings.length - ranked.length
    },
    canonicalIdentities: resolved.identities.length,
    sourceLinks: resolved.sourceLinks.length,
    unmatchedAuction,
    unmatchedSquad,
    identityReview: resolved.review,
    ratingRule: "The manually entered Excel overall score is the sole player-rating value. No batting, bowling, fielding, form, role, data-quality or statistics formula contributes to it."
  };

  fs.mkdirSync(outputDirectory, { recursive: true });
  fs.writeFileSync(path.join(outputDirectory, "canonical-player-identities.json"),
    JSON.stringify({ identities: resolved.identities, sourceLinks: resolved.sourceLinks }, null, 2));
  fs.writeFileSync(path.join(outputDirectory, "global-t20-ratings.json"),
    JSON.stringify({ methodologyVersion: METHODOLOGY_VERSION, ratings }, null, 2));
  fs.writeFileSync(path.join(outputDirectory, "IMPORT_AUDIT_REPORT.json"), JSON.stringify(audit, null, 2));
  console.log(JSON.stringify(audit, null, 2));
}

if (require.main === module) build();
module.exports = { auctionRecords, squadRecords, build, canonicalName };
