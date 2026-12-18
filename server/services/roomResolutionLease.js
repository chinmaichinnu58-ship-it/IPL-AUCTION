const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
const { AsyncLocalStorage } = require('node:async_hooks');

const schema = new mongoose.Schema({
  _id: String, owner: String, expiresAt: Date, token: { type: Number, default: 0 },
  writeSerial: { type: Number, default: 0 }
}, { versionKey: false });
const Lease = mongoose.models.RoomResolutionLease || mongoose.model('RoomResolutionLease', schema);
const context = new AsyncLocalStorage();
const LEASE_MS = 30000;
const activeResolutions = new Set();
let acceptingResolutions = true;

class ExpiredResolutionLeaseError extends Error {
  constructor() { super('The room resolution lease is no longer current.'); this.name = 'ExpiredResolutionLeaseError'; }
}

async function assertResolutionFence(session) {
  const scope = context.getStore();
  if (!scope) return;
  if (!scope.active || scope.lost) throw new ExpiredResolutionLeaseError();
  if (!session) throw new Error('A transaction is required for a fenced write.');
  // Writing the lease document makes acquisition and this transaction conflict.
  const result = await Lease.updateOne({
    _id: scope.roomId, owner: scope.owner, token: scope.token, expiresAt: { $gt: new Date() }
  }, { $inc: { writeSerial: 1 } }, { session });
  if (!result.matchedCount) throw new ExpiredResolutionLeaseError();
}

async function fencedResolutionWrite(work) {
  if (!context.getStore()) return work(undefined);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      await assertResolutionFence(session);
      result = await work(session);
    });
    return result;
  } finally { await session.endSession(); }
}

async function withRoomResolutionLease(roomId, work) {
  const current = context.getStore();
  if (current?.roomId === roomId && current.active && !current.lost) return work();
  if (!acceptingResolutions) return null;
  const pending = acquireAndRun(roomId, work);
  activeResolutions.add(pending);
  try { return await pending; }
  finally { activeResolutions.delete(pending); }
}

async function acquireAndRun(roomId, work) {
  const owner = randomUUID();
  const now = new Date();
  let lease;
  try {
    lease = await Lease.findOneAndUpdate({
      _id: roomId, $or: [{ expiresAt: { $lte: now } }, { expiresAt: { $exists: false } }]
    }, { $set: { owner, expiresAt: new Date(+now + LEASE_MS) }, $inc: { token: 1 }, $setOnInsert: { writeSerial: 0 } },
    { upsert: true, new: true, setDefaultsOnInsert: false });
  } catch (error) {
    if (error.code === 11000) return null;
    throw error;
  }
  if (!lease) return null;
  const scope = { roomId, owner, token: lease.token, active: true, lost: false };
  let renewing = false;
  const renewal = setInterval(async () => {
    if (renewing || !scope.active || scope.lost) return;
    renewing = true;
    try {
      const now = new Date();
      const result = await Lease.updateOne({
        _id: roomId, owner, token: scope.token, expiresAt: { $gt: now }
      }, { $set: { expiresAt: new Date(+now + LEASE_MS) } });
      if (!result.matchedCount) scope.lost = true;
    } catch (error) {
      scope.lost = true;
      console.error('[Auction] Lease renewal failed:', error.message);
    } finally { renewing = false; }
  }, LEASE_MS / 3);
  renewal.unref?.();
  try { return await context.run(scope, work); }
  finally {
    scope.active = false;
    clearInterval(renewal);
    // Keep the token counter across releases and process restarts.
    await Lease.updateOne({ _id: roomId, owner, token: scope.token },
      { $set: { expiresAt: new Date(0) }, $unset: { owner: 1 } })
      .catch(error => console.error('[Auction] Lease release failed:', error.message));
  }
}

function stopAcceptingResolutions() {
  acceptingResolutions = false;
}

async function drainResolutions() {
  await Promise.allSettled([...activeResolutions]);
}

module.exports = {
  withRoomResolutionLease, assertResolutionFence, fencedResolutionWrite, ExpiredResolutionLeaseError,
  stopAcceptingResolutions, drainResolutions
};
