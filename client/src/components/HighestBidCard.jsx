function HighestBidCard({ bid, basePrice }) {
  // basePrice is stored in lakhs; bid.amount is stored in rupees.
  const basePriceCr = Number.isFinite(Number(basePrice)) ? Number(basePrice) / 100 : 0;
  const currentBidCr = Number.isFinite(Number(bid?.amount)) ? Number(bid.amount) / 10000000 : 0;

  return (
    <section
      style={{
        position: "relative",
        overflow: "hidden",
        padding: "24px",
        borderRadius: "20px",
        border: "1px solid rgba(148, 163, 184, 0.22)",
        background: "linear-gradient(145deg, #111827 0%, #172033 55%, #101827 100%)",
        color: "#f8fafc",
        boxShadow: "0 18px 45px rgba(2, 6, 23, 0.28)",
        fontFamily: "Inter, system-ui, sans-serif",
      }}
      aria-live="polite"
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div>
          <div style={{ color: "#94a3b8", fontSize: 11, fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase" }}>
            {bid ? "Leading bid" : "Opening value"}
          </div>
          <h2 style={{ margin: "7px 0 0", fontSize: 20, fontWeight: 800, letterSpacing: "-0.03em" }}>
            {bid?.teamName || "Base price"}
          </h2>
        </div>
        <span style={{ padding: "7px 10px", borderRadius: 999, background: bid ? "rgba(34,197,94,.14)" : "rgba(59,130,246,.14)", color: bid ? "#86efac" : "#93c5fd", fontSize: 10, fontWeight: 800, letterSpacing: ".12em" }}>
          {bid ? "LIVE BID" : "BASE PRICE"}
        </span>
      </div>
      <div style={{ marginTop: 22, fontSize: 38, lineHeight: 1, fontWeight: 900, letterSpacing: "-0.05em", fontVariantNumeric: "tabular-nums" }}>
        ₹{(bid ? currentBidCr : basePriceCr).toFixed(2)} <span style={{ color: "#94a3b8", fontSize: 17, letterSpacing: 0 }}>Cr</span>
      </div>
      <div style={{ marginTop: 12, color: "#94a3b8", fontSize: 12 }}>
        {bid ? "Current highest offer" : "Player's listed auction base price"}
      </div>
      <div aria-hidden="true" style={{ position: "absolute", width: 150, height: 150, borderRadius: "50%", right: -65, bottom: -95, background: bid ? "rgba(34,197,94,.12)" : "rgba(59,130,246,.12)", filter: "blur(2px)" }} />
    </section>
  );
}

export default HighestBidCard;
