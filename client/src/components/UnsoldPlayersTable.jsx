function UnsoldPlayersTable({ unsoldPlayers }) {
  return (
    <div
      style={{
        border: "1px solid #ccc",
        padding: "20px",
        borderRadius: "10px",
        marginTop: "30px"
      }}
    >
      <h2>Unsold Players</h2>

      <table
        style={{
          width: "100%",
          borderCollapse: "collapse"
        }}
      >
        <thead>
          <tr>
            <th
              style={{
                border: "1px solid #ccc",
                padding: "10px"
              }}
            >
              Player
            </th>
          </tr>
        </thead>

        <tbody>
          {unsoldPlayers.map((player) => (
            <tr key={player._id}>
              <td
                style={{
                  border: "1px solid #ccc",
                  padding: "10px"
                }}
              >
                {player.playerName}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default UnsoldPlayersTable;