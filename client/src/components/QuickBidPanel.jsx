import { useEffect, useState } from "react";
import api from "../services/api";

const REMOTE_LOGOS = {
  CSK: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313421.logo.png',
  DC: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313422.logo.png',
  GT: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/334700/334707.png',
  KKR: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313419.logo.png',
  LSG: 'https://images.seeklogo.com/logo-png/46/1/lucknow-super-giants-logo-png_seeklogo-465449.png',
  MI: 'https://upload.wikimedia.org/wikipedia/en/thumb/c/cd/Mumbai_Indians_Logo.svg/500px-Mumbai_Indians_Logo.svg.png',
  PBKS: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/317000/317003.png',
  RCB: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313418.logo.png',
  RR: 'https://img1.hscicdn.com/image/upload/f_auto,t_ds_square_w_160,q_50/lsci/db/PICTURES/CMS/313400/313423.logo.png',
  SRH: 'https://upload.wikimedia.org/wikipedia/en/thumb/5/51/Sunrisers_Hyderabad_Logo.svg/500px-Sunrisers_Hyderabad_Logo.svg.png'
};

function QuickBidPanel({
  playerName,
  currentBid,
  onBidPlaced,
  onBidResetTimer
}) {
  const [teams, setTeams] = useState([]);

  useEffect(() => {
    let active = true;
    api.get("/teams").then(res => { if (active) setTeams(res.data); })
      .catch(error => { if (active) console.error(error); });
    return () => { active = false; };
  }, []);

  const placeQuickBid = async (teamName) => {
    try {
      const nextAmount = currentBid + 1000000;

      await api.post("/bids", {
        playerName,
        teamName,
        amount: nextAmount
      });

      onBidPlaced();

      if (onBidResetTimer) {
        onBidResetTimer();
      }
    } catch (error) {
      console.error(error);
    }
  };

  return (
    <div className="auction-card">
      <h2>Live Bidding</h2>

      <div
        style={{
          fontSize: "32px",
          fontWeight: "bold",
          color: "#22c55e",
          marginBottom: "20px"
        }}
      >
        ₹{(currentBid / 10000000).toFixed(1)} Cr
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "15px"
        }}
      >
        {teams.map((team) => {
          const code = (team.teamName || "").toUpperCase();
          return (
            <button
              key={team._id || team.teamName}
              onClick={() =>
                placeQuickBid(team.teamName)
              }
              style={{
                width: "140px",
                height: "120px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                fontWeight: "bold"
              }}
            >
              <img
                src={`/logos/${team.teamName.toLowerCase()}.png`}
                alt={team.teamName}
                style={{
                  width: "50px",
                  height: "50px",
                  objectFit: "contain"
                }}
                onError={(e) => {
                  if (REMOTE_LOGOS[code] && e.target.src !== REMOTE_LOGOS[code]) {
                    e.target.src = REMOTE_LOGOS[code];
                  } else {
                    e.target.style.display = "none";
                  }
                }}
              />

              <span>{team.teamName}</span>

              <span>+10L</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default QuickBidPanel;
