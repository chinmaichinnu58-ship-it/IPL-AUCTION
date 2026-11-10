const { validateAndPriceCustomRetentions } = require("./customRetention");

function retentionValue(player = {}) {
  const role = String(player.role || "").toLowerCase();
  const historical = Number(player.historicalRetentionPrice || player.basePrice || 0);
  const roleValue = /wicket.?keeper/.test(role) ? 1.15 : /all.?round/.test(role) ? 1.1 : 1;
  const verifiedSource = String(player.metadataSource || "").startsWith("OFFICIAL") ? 0.08 : 0;
  return historical * roleValue + verifiedSource;
}

function chooseBotRetentions(players = []) {
  const candidates = [...players].filter(player => player?.name && player.country && player.cappedStatus);
  const capped = candidates.filter(player => String(player.cappedStatus).toLowerCase() === "capped")
    .sort((a, b) => retentionValue(b) - retentionValue(a) || String(a.name).localeCompare(String(b.name)))
    .slice(0, 4);
  const uncappedIndian = candidates.filter(player => String(player.cappedStatus).toLowerCase() === "uncapped" && player.country === "India")
    .sort((a, b) => retentionValue(b) - retentionValue(a) || String(a.name).localeCompare(String(b.name)))
    .slice(0, 2);
  const selected = [...capped, ...uncappedIndian].slice(0, 6);
  return {
    players: selected,
    validation: validateAndPriceCustomRetentions(selected.map(player => ({
      name: player.name,
      country: player.country,
      cappedStatus: player.cappedStatus
    })))
  };
}

module.exports = { retentionValue, chooseBotRetentions };
