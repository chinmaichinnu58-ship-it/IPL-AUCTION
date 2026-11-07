import { useState, useEffect } from "react";

function getInitials(name = "") {
  return String(name).trim().split(/\s+/).slice(0, 2).map(part => part[0] || "").join("").toUpperCase() || "P";
}

function PlayerCard({ player }) {
  const [imageFailed, setImageFailed] = useState(false);
  const name = player?.name || player?.playerName || "Unknown Player";
  const role = player?.role || "Player";
  const country = player?.country || player?.nationality || "—";
  // Player.basePrice is stored in lakhs: 200 means ₹2.00 Cr.
  const basePriceLakhs = Number(player?.basePrice);
  const basePriceCr = Number.isFinite(basePriceLakhs) ? basePriceLakhs / 100 : null;
  const photo = player?.photoUrl || player?.imageUrl || player?.photo || player?.image;

  useEffect(() => {
    setImageFailed(false);
  }, [name, photo]);

  if (!player) return null;

  return (
    <article style={{
      width: "100%", maxWidth: 360, overflow: "hidden", position: "relative",
      border: "1px solid rgba(148,163,184,.2)", borderRadius: 22,
      background: "linear-gradient(155deg,#172033 0%,#0b1220 62%,#111827 100%)",
      color: "#f8fafc", boxShadow: "0 18px 42px rgba(2,6,23,.24)",
      fontFamily: "Inter, system-ui, sans-serif"
    }}>
      <div style={{ height: 7, background: "linear-gradient(90deg,#f59e0b,#f97316,#e11d48)" }} />
      <div style={{ padding: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: ".18em", color: "#94a3b8" }}>IPL AUCTION • PLAYER PROFILE</span>
          <span style={{ padding: "6px 9px", borderRadius: 999, background: "rgba(245,158,11,.13)", color: "#fbbf24", fontSize: 10, fontWeight: 800 }}>PLAYER</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 22 }}>
          <div style={{ width: 100, height: 100, flex: "0 0 100px", position: "relative", overflow: "hidden", borderRadius: "50%", background: "linear-gradient(145deg,#334155,#0f172a)", border: "2px solid rgba(255,255,255,.14)", display: "grid", placeItems: "center", boxShadow: "0 4px 14px rgba(0,0,0,.35)" }}>
            {photo && !imageFailed ? (
              <img src={photo} alt={name} onError={() => setImageFailed(true)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top center" }} />
            ) : (
              <span aria-label={`${name} photo unavailable`} style={{ color: "#f8fafc", fontSize: 30, fontWeight: 900, letterSpacing: "-.02em" }}>{getInitials(name)}</span>
            )}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ color: "#fbbf24", fontSize: 11, fontWeight: 800, letterSpacing: ".12em", textTransform: "uppercase" }}>{role}</div>
            <h2 style={{ margin: "7px 0 8px", fontSize: 23, lineHeight: 1.08, fontWeight: 900, letterSpacing: "-.04em", overflowWrap: "anywhere" }}>{name}</h2>
            <div style={{ color: "#cbd5e1", fontSize: 13 }}>{country}</div>
          </div>
        </div>

        <div style={{ marginTop: 20, padding: 16, borderRadius: 16, background: "rgba(255,255,255,.045)", border: "1px solid rgba(148,163,184,.13)" }}>
          <div style={{ color: "#94a3b8", fontSize: 10, fontWeight: 800, letterSpacing: ".16em" }}>BASE PRICE</div>
          <div style={{ marginTop: 7, fontSize: 30, lineHeight: 1, fontWeight: 900, letterSpacing: "-.04em", fontVariantNumeric: "tabular-nums" }}>
            {basePriceCr === null ? "Not available" : <>₹{basePriceCr.toFixed(2)} <span style={{ color: "#94a3b8", fontSize: 15 }}>Cr</span></>}
          </div>
          {basePriceCr !== null && <div style={{ marginTop: 7, color: "#94a3b8", fontSize: 12 }}>₹{basePriceLakhs.toLocaleString("en-IN")} lakh</div>}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginTop: 16, color: "#94a3b8", fontSize: 11 }}>
          <span>{player.cappedStatus || player.status || "Auction player"}</span>
          {player.setName && <span>{player.setName}</span>}
        </div>
      </div>
    </article>
  );
}

export default PlayerCard;
