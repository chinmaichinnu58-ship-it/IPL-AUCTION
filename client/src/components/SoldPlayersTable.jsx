function SoldPlayersTable({ soldPlayers }) {
  return (
    <div
      style={{
        border: "1px solid #ccc",
        padding: "20px",
        borderRadius: "10px",
        marginTop: "30px"
      }}
    >
      <h2>Sold Players</h2>

      <table
        style={{
          width: "100%",
          borderCollapse: "collapse"
        }}
      >
        <thead>
          <tr>
            <th style={{ border: "1px solid #ccc", padding: "10px" }}>
              Player
            </th>

            <th style={{ border: "1px solid #ccc", padding: "10px" }}>
              Team
            </th>

            <th style={{ border: "1px solid #ccc", padding: "10px" }}>
              Price
            </th>
          </tr>
        </thead>

        <tbody>
          {soldPlayers.map((player) => (
            <tr key={player._id}>
              <td style={{ border: "1px solid #ccc", padding: "10px" }}>
                {player.playerName}
              </td>

              <td style={{ border: "1px solid #ccc", padding: "10px" }}>
                {player.teamName}
              </td>

              <td style={{ border: "1px solid #ccc", padding: "10px" }}>
                ₹{Number(player.soldPrice/10000000).toFixed(1)} Cr
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default SoldPlayersTable;