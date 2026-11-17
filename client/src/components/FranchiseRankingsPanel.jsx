import { useEffect, useState } from "react";
import api from "../services/api";
import "./FranchiseRankingsPanel.css";

const logoFor = teamCode => `/logos/${String(teamCode || "").toLowerCase()}.png`;

export default function FranchiseRankingsPanel({ roomCode, userTeam }) {
  const [rankings, setRankings] = useState([]);
  const [message, setMessage] = useState("Loading live squad ratings…");
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data } = await api.get(`/ratings/franchises/${encodeURIComponent(roomCode)}`);
        if (active) { setRankings(data.rankings || []); setMessage(""); }
      } catch (error) {
        if (active) setMessage(error?.response?.data?.message || "Rankings appear once franchise squads are available.");
      }
    };
    if (roomCode) load();
    const timer = setInterval(load, 10000);
    return () => { active = false; clearInterval(timer); };
  }, [roomCode]);

  return <section className="frp" aria-label="Live franchise rankings">
    <header><div><span>LIVE TEAM RANKINGS</span><b>Average squad rating</b></div><small>updates after squad changes</small></header>
    {message ? <p className="frp-empty">{message}</p> : <ol>{rankings.map(team => <li className={team.teamName === userTeam ? "is-user" : ""} key={team.teamName}>
      <strong>{team.rank}</strong><img className="frp-logo" src={logoFor(team.teamName)} alt="" onError={event => { event.currentTarget.style.visibility = "hidden"; }} /><div><b>{team.teamName}</b><small>{team.ratedPlayers}/{team.squadPlayers} rated</small></div><em>{team.overallFranchiseRating ?? "—"}</em>
    </li>)}</ol>}
    {!message && <footer>Average of rated squad players. Unrated players are excluded.</footer>}
  </section>;
}
