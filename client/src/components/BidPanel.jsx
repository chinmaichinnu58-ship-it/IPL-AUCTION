import { useState } from "react";
import api from "../services/api";

function BidPanel({ playerName, onBidPlaced }) {
  const [teamName, setTeamName] = useState("");
  const [amount, setAmount] = useState("");

  const placeBid = async () => {
    try {
      await api.post("/bids", {
        playerName,
        teamName,
        amount: Number(amount)
      });

      alert("Bid Placed Successfully");

      setTeamName("");
      setAmount("");

      if (onBidPlaced) {
        onBidPlaced();
      }
    } catch (error) {
      console.error(error);
      alert("Failed to place bid");
    }
  };

  return (
    <div
      style={{
        border: "1px solid #ccc",
        padding: "20px",
        marginTop: "20px",
        borderRadius: "10px"
      }}
    >
      <h2>Place Bid</h2>

      <input
        type="text"
        placeholder="Team Name"
        value={teamName}
        onChange={(e) => setTeamName(e.target.value)}
      />

      <br />
      <br />

      <input
        type="number"
        placeholder="Bid Amount"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />

      <br />
      <br />

      <button onClick={placeBid}>
        Place Bid
      </button>
    </div>
  );
}

export default BidPanel;