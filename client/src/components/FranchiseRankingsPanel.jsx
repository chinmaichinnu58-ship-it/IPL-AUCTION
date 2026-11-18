import { useEffect, useState } from "react";
import api from "../services/api";
import "./FranchiseRankingsPanel.css";

const logoFor = teamCode => `/logos/${String(teamCode || "").toLowerCase()}.png`;
const isDesktopLayout = () => typeof window === "undefined" || typeof window.matchMedia !== "function" || window.matchMedia("(min-width: 721px)").matches;

export default function FranchiseRankingsPanel({ roomCode, userTeam, collapsibleOnMobile = false }) {
  const [rankings, setRankings] = useState([]);
  const [message, setMessage] = useState("Loading live squad ratings…");
  const [expanded, setExpanded] = useState(() => !collapsibleOnMobile || isDesktopLayout());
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

  useEffect(() => {
    if (!collapsibleOnMobile || typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia("(min-width: 721px)");
    const update = () => setExpanded(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [collapsibleOnMobile]);

  const rankingList = message ? <p className="frp-empty">{message}</p> : <><ol>{rankings.map(team => <li className={team.teamName === userTeam ? "is-user" : ""} key={team.teamName}>
      <strong>{team.rank}</strong><img className="frp-logo" src={logoFor(team.teamName)} alt="" onError={event => { event.currentTarget.style.visibility = "hidden"; }} /><div><b>{team.teamName}</b><small>{team.ratedPlayers}/{team.squadPlayers} rated</small></div><em>{team.overallFranchiseRating ?? "—"}</em>
    </li>)}</ol><footer>Average of rated squad players. Unrated players are excluded.</footer></>;
  const heading = <header><div><span>LIVE TEAM RANKINGS</span><b>Average squad rating</b></div><small>updates after squad changes</small></header>;

  if (!collapsibleOnMobile) return <section className="frp" aria-label="Live franchise rankings">{heading}{rankingList}</section>;
  return <section className="frp frp-mobile" aria-label="Live franchise rankings">
    <details open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
      <summary><span><b>Franchise rankings</b><small>10 teams · live averages</small></span><em>{expanded ? "Hide" : "View"}</em></summary>
      <div className="frp-mobile-body">{heading}{rankingList}</div>
    </details>
  </section>;
}
