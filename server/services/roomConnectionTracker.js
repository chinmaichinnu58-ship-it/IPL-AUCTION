class RoomConnectionTracker {
  constructor() {
    this.rooms = new Map();
  }

  join(roomId, teamName, userType, socketId) {
    if (!this.rooms.has(roomId)) this.rooms.set(roomId, new Map());
    const teams = this.rooms.get(roomId);
    if (!teams.has(teamName)) teams.set(teamName, { userType, socketIds: new Set() });
    const manager = teams.get(teamName);
    manager.userType = userType;
    manager.socketIds.add(socketId);
  }

  leave(roomId, teamName, socketId) {
    const teams = this.rooms.get(roomId);
    const manager = teams?.get(teamName);
    manager?.socketIds.delete(socketId);
    if (manager?.socketIds.size === 0) teams.delete(teamName);
    if (teams?.size === 0) this.rooms.delete(roomId);
  }

  list(roomId) {
    return [...(this.rooms.get(roomId) || new Map()).entries()].map(([teamName, manager]) => ({
      teamName,
      userType: manager.userType
    }));
  }

  snapshot(roomId) {
    const managers = this.list(roomId);
    return {
      count: managers.length,
      connectedList: managers.map(manager => manager.teamName),
      hostOnline: managers.some(manager => manager.userType === 'HOST')
    };
  }
}

module.exports = { RoomConnectionTracker };
