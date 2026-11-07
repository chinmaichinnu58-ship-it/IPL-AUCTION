class AuctionEngine {
  constructor(players) {
    this.players = players;
    this.currentIndex = 0;
    this.soldPlayers = [];
    this.unsoldPlayers = [];
  }

  getCurrentPlayer() {
    return this.players[this.currentIndex];
  }

  nextPlayer() {
    this.currentIndex++;

    if (this.currentIndex >= this.players.length) {
      return null;
    }

    return this.players[this.currentIndex];
  }

  sellPlayer(player, team, price) {
    this.soldPlayers.push({
      player,
      team,
      price
    });
  }

  markUnsold(player) {
    this.unsoldPlayers.push(player);
  }
}

module.exports = AuctionEngine;