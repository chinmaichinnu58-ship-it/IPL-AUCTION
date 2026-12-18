import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const mongoose = require('mongoose');
const { withRoomResolutionLease, assertResolutionFence, ExpiredResolutionLeaseError } = require('./roomResolutionLease');
const uri = process.env.AUCTION_TEST_MONGO_URI;
const dbName = 'auction_lease_test_' + randomUUID().replaceAll('-', '');

describe.skipIf(!uri)('MongoDB room resolution transactions', () => {
  let Lease;
  beforeAll(async () => {
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10000 });
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== 'isdbgrid') throw new Error('A replica set or sharded cluster is required.');
    Lease = mongoose.model('RoomResolutionLease');
    await Lease.init();
  }, 30000);
  afterAll(async () => {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('rejects a superseded holder after expiry and reacquisition', async () => {
    let resume, started;
    const ready = new Promise(resolve => { started = resolve; });
    const wait = new Promise(resolve => { resume = resolve; });
    const older = withRoomResolutionLease('ROOM01', async () => {
      started();
      await wait;
      const session = await mongoose.startSession();
      try {
        await expect(session.withTransaction(() => assertResolutionFence(session)))
          .rejects.toBeInstanceOf(ExpiredResolutionLeaseError);
      } finally { await session.endSession(); }
    });
    await ready;
    try {
      await Lease.updateOne({ _id: 'ROOM01' }, { $set: { expiresAt: new Date(0) } });
      await withRoomResolutionLease('ROOM01', async () => {
        const session = await mongoose.startSession();
        try { await session.withTransaction(() => assertResolutionFence(session)); }
        finally { await session.endSession(); }
      });
    } finally { resume(); await older; }
    expect((await Lease.findById('ROOM01').lean()).token).toBe(2);
  });

  it('rolls back the fence write with the transaction', async () => {
    await withRoomResolutionLease('ROOM02', async () => {
      const session = await mongoose.startSession();
      try {
        await expect(session.withTransaction(async () => {
          await assertResolutionFence(session);
          throw new Error('interrupted');
        })).rejects.toThrow('interrupted');
      } finally { await session.endSession(); }
    });
    expect((await Lease.findById('ROOM02').lean()).writeSerial).toBe(0);
  });
});
