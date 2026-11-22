class RoomConnectionTracker {
  constructor() {
    this.rooms = new Map();
  }

  join(roomId, teamName, userType, socketId) {
    if (!this.rooms.has(roomId)) this.rooms.set(roomId, new Map());
    const teams = this.rooms.get(roomId);
    if (!teams.has(teamName)) teams.set(teamName, { socketTypes: new Map() });
    teams.get(teamName).socketTypes.set(socketId, String(userType || "MANAGER").toUpperCase());
  }

  leave(roomId, teamName, socketId) {
    const teams = this.rooms.get(roomId);
    const team = teams?.get(teamName);
    team?.socketTypes.delete(socketId);
    if (team?.socketTypes.size === 0) teams.delete(teamName);
    if (teams?.size === 0) this.rooms.delete(roomId);
  }

  list(roomId) {
    return [...(this.rooms.get(roomId) || new Map()).entries()].map(([teamName, team]) => {
      const roles = [...team.socketTypes.values()];
      const isHost = roles.includes("HOST");
      return {
        teamName,
        userType: isHost ? "HOST" : (roles[0] || "MANAGER"),
        hostOnline: isHost
      };
    });
  }

  snapshot(roomId) {
    const managers = this.list(roomId);
    return {
      count: managers.length,
      connectedList: managers.map(manager => manager.teamName),
      hostOnline: managers.some(manager => manager.hostOnline)
    };
  }
}

module.exports = { RoomConnectionTracker };
