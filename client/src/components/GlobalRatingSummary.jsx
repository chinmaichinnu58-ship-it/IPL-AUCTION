import "./GlobalRatingSummary.css";

const display = value => value == null ? "—" : Math.round(value);

export default function GlobalRatingSummary({ rating }) {
  const overall = rating?.ratings?.overall;
  if (overall == null) {
    return <aside className="grs grs-pending" aria-label="Manual player rating">
      <span>PLAYER OVERALL RATING</span>
      <b>Not rated</b>
      <small>No manual rating is available for this player.</small>
    </aside>;
  }
  return <aside className="grs" aria-label="Manual player rating">
    <header><span>PLAYER OVERALL RATING</span><small>MANUAL SCORE</small></header>
    <div className="grs-overall">
      <strong>{display(overall)}</strong>
      <div><b> / 100</b><small>Assigned manually</small></div>
    </div>
  </aside>;
}
