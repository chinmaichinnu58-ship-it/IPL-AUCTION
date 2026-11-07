class SetManager {
  constructor(sets) {
    this.sets = sets;
    this.currentSet = 0;
  }

  getCurrentSet() {
    return this.sets[this.currentSet];
  }

  nextSet() {
    this.currentSet++;

    if (this.currentSet >= this.sets.length) {
      return null;
    }

    return this.sets[this.currentSet];
  }
}

module.exports = SetManager;