export const IPL_FRANCHISES = [
  { code: "CSK", name: "Chennai", full: "Chennai Super Kings", chant: "WHISTLE PODU", logo: "/logos/csk.png" },
  { code: "MI", name: "Mumbai", full: "Mumbai Indians", chant: "AALA RE", logo: "/logos/mi.png" },
  { code: "RCB", name: "Bengaluru", full: "Royal Challengers Bengaluru", chant: "PLAY BOLD", logo: "/logos/rcb.png" },
  { code: "KKR", name: "Kolkata", full: "Kolkata Knight Riders", chant: "KORBO LORBO JEETBO", logo: "/logos/kkr.png" },
  { code: "SRH", name: "Hyderabad", full: "Sunrisers Hyderabad", chant: "ORANGE ARMY", logo: "/logos/srh.png" },
  { code: "RR", name: "Rajasthan", full: "Rajasthan Royals", chant: "HALLA BOL", logo: "/logos/rr.png" },
  { code: "DC", name: "Delhi", full: "Delhi Capitals", chant: "ROAR MACHA", logo: "/logos/dc.png" },
  { code: "GT", name: "Gujarat", full: "Gujarat Titans", chant: "AAVA DE", logo: "/logos/gt.png" },
  { code: "LSG", name: "Lucknow", full: "Lucknow Super Giants", chant: "AB APNI BAARI HAI", logo: "/logos/lsg.png" },
  { code: "PBKS", name: "Punjab", full: "Punjab Kings", chant: "SADDA PUNJAB", logo: "/logos/pbks.png" }
];

export const FRANCHISE_BY_CODE = Object.fromEntries(
  IPL_FRANCHISES.map((team) => [team.code, team])
);

export const REMOTE_FRANCHISE_LOGOS = {
  CSK: "https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313421.logo.png",
  DC: "https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313422.logo.png",
  GT: "https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/334700/334707.png",
  KKR: "https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313419.logo.png",
  LSG: "https://images.seeklogo.com/logo-png/46/1/lucknow-super-giants-logo-png_seeklogo-465449.png",
  MI: "https://upload.wikimedia.org/wikipedia/en/thumb/c/cd/Mumbai_Indians_Logo.svg/500px-Mumbai_Indians_Logo.svg.png",
  PBKS: "https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/317000/317003.png",
  RCB: "https://upload.wikimedia.org/wikipedia/en/thumb/d/d4/Royal_Challengers_Bengaluru_Logo.svg/500px-Royal_Challengers_Bengaluru_Logo.svg.png",
  RR: "https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313423.logo.png",
  SRH: "https://upload.wikimedia.org/wikipedia/en/thumb/5/51/Sunrisers_Hyderabad_Logo.svg/500px-Sunrisers_Hyderabad_Logo.svg.png"
};

export function getFranchiseMeta(code) {
  const key = String(code || "").trim().toUpperCase();
  return FRANCHISE_BY_CODE[key] || { code: key || "TEAM", name: key || "Franchise", full: key || "Franchise", logo: "" };
}

export function dedupeTeamsByCode(teams) {
  if (!Array.isArray(teams)) return [];
  const map = new Map();
  teams.forEach((team) => {
    const code = String(team?.teamName || team?.code || "").trim().toUpperCase();
    if (!code) return;
    if (!map.has(code)) {
      map.set(code, { ...team, teamName: code });
    }
  });
  return Array.from(map.values());
}
