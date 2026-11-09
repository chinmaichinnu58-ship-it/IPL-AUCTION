import React from "react";
import "./TeamDashboard.css";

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

function TeamDashboard({ teams = [] }) {
  const formatCr = value => `₹${(Number(value || 0) / 10000000).toFixed(2)} Cr`;
  const orderedTeams = [...teams].sort((a, b) => Number(b.purse || 0) - Number(a.purse || 0));

  return (
    <section className="team-command-dashboard">
      <div className="team-command-heading">
        <div>
          <span className="team-command-kicker">FRANCHISE CONTROL ROOM</span>
          <h2>Team Dashboard</h2>
          <p>Live purse position and squad build across all franchises.</p>
        </div>
        <span className="team-command-live"><i /> LIVE OVERVIEW</span>
      </div>
      <div className="team-command-grid">
        {orderedTeams.map((team, index) => {
          const squad = Array.isArray(team.squad) ? team.squad : [];
          const purse = Number(team.purse || 0);
          const startingPurse = team.edition === "2026-mini" ? 1250000000 : 1200000000;
          const spent = Math.max(0, startingPurse - purse);
          const spendPercent = Math.min(100, (spent / startingPurse) * 100);
          const code = (team.teamName || "").toUpperCase();
          return (
            <article className="team-command-card" key={team._id || team.teamName} style={{ "--team-order": index }}>
              <div className="team-command-card-top">
                <span className="team-command-rank">{String(index + 1).padStart(2, "0")}</span>
                <img
                  src={`/logos/${code.toLowerCase()}.png`}
                  alt=""
                  className="team-command-logo"
                  style={{ width: 28, height: 28, objectFit: "contain", borderRadius: 4 }}
                  onError={(e) => {
                    if (REMOTE_LOGOS[code] && e.target.src !== REMOTE_LOGOS[code]) {
                      e.target.src = REMOTE_LOGOS[code];
                    } else {
                      e.target.style.display = "none";
                    }
                  }}
                />
                <h3>{team.teamName}</h3>
                <span className="team-command-squad-count">{squad.length}/25 PLAYERS</span>
              </div>
              <div className="team-command-purse"><strong>{formatCr(purse)}</strong><span>REMAINING PURSE</span></div>
              <div className="team-command-meter"><span style={{ width: `${spendPercent}%` }} /></div>
              <div className="team-command-meta"><span>Spent {formatCr(spent)}</span><span>{squad.length} signed</span></div>
              <div className="team-command-roster">
                {squad.length ? squad.slice(0, 4).map((player, playerIndex) => (
                  <div className="team-command-player" key={`${player.playerName || player.name || "player"}-${playerIndex}`}>
                    <span>{player.playerName || player.name || "Player"}</span>
                    <b>{formatCr(player.price)}</b>
                  </div>
                )) : <p>No players signed yet</p>}
                {squad.length > 4 && <small>+{squad.length - 4} more in squad</small>}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default TeamDashboard;
