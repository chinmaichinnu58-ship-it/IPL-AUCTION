const normalizePlayerName = value => String(value || "")
  .normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, " ")
  .trim()
  .replace(/\s+/g, " ");

// The 2024 retention lookup stores an old 100px headshot for Dhoni. The
// retained-player source already supplies this official, high-resolution IPL
// asset, so it must win before that thumbnail reaches the Arena spotlight.
const HIGH_RESOLUTION_PHOTO_OVERRIDES = {
  "ms dhoni": "https://www.iplt20.com/_next/image?url=%2Fapi%2Fteam-assets%3Fpathname%3Dplayer%252F8903%252F1622%252F11318.png%26brand%3Dipl%26fallback%3Dfallback-player-men&w=1200&q=90"
};

// Shared by the auction card and Playing XI: every candidate comes from that
// player's own verified player/stat record or the existing verified portrait.
export const resolvePlayerPhoto = (player, record) => {
  const name = player?.name || player?.playerName || player?.fullName || "";
  const setCode = String(player?.setName || "").split(":")[0].trim().toUpperCase();
  const candidates = [];
  const add = value => {
    if (typeof value === "string" && value.trim() && !candidates.includes(value.trim())) candidates.push(value.trim());
  };

  const normalizedName = normalizePlayerName(name);
  // The supplied squad data uses verified ESPNcricinfo portraits, but many
  // are explicitly transformed to 100px.  The same source supports its
  // documented 600px rendition, preserving the player identity while giving
  // broadcast cards a usable source before the original thumbnail fallback.
  const highResolutionVariant = value => typeof value === "string" && /img1\.hscicdn\.com\/image\/upload\/.*t_h_100/i.test(value)
    ? value.replace(/t_h_100/i, "t_h_600")
    : value;
  add(HIGH_RESOLUTION_PHOTO_OVERRIDES[normalizedName]);
  if (normalizedName === "sai sudharsan") {
    add("https://www.iplt20.com/_next/image?url=%2Fapi%2Fteam-assets%3Fpathname%3Dplayer%252F8903%252F2879%252F74538.png%26brand%3Dipl%26fallback%3Dfallback-player-men&w=750&q=75");
  }
  if (setCode === "CR1") add(player?.photoUrl || player?.imageUrl || player?.image);
  [record?.photoUrl, record?.imageUrl, record?.image, player?.photoUrl, player?.imageUrl, player?.image].forEach(value => {
    add(highResolutionVariant(value));
    add(value);
  });
  if (normalizedName === "sai sudharsan") {
    add("https://img1.hscicdn.com/image/upload/f_auto,t_h_100/lsci/db/PICTURES/CMS/390600/390648.2.png");
  }

  const sourceResolution = url => {
    const width = Number(url.match(/[?&]w=(\d+)/i)?.[1]);
    const height = Number(url.match(/t_h_(\d+)/i)?.[1]);
    if (width) return width;
    if (height) return height;
    if (/fallback-player/i.test(url)) return 1;
    return 500;
  };
  return candidates
    .map((url, index) => ({ url, index, resolution: sourceResolution(url) }))
    .sort((a, b) => b.resolution - a.resolution || a.index - b.index)
    .map(({ url }) => url);
};
