import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { fork } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const mongoose = require('mongoose');
const AuctionState = require('../models/AuctionState');
const Bid = require('../models/Bid');
const { io: connect } = require('socket.io-client');
const uri = process.env.AUCTION_TEST_MONGO_URI;
const dbName = 'auction_phase6_test_' + randomUUID().replaceAll('-', '');

describe.skipIf(!uri)('two isolated service processes with MongoDB', () => {
  const workers = [], clients = [], ports = [];
  let connection;
  function waitMessage(worker, predicate, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const finish = (error, value) => {
        clearTimeout(timer);
        worker.off('message', onMessage);
        worker.off('exit', onExit);
        worker.off('error', onError);
        if (error) reject(error); else resolve(value);
      };
      const onMessage = message => {
        if (message.startupError) finish(new Error(message.startupError));
        else if (predicate(message)) finish(message.error ? new Error(message.error) : null, message);
      };
      const onExit = code => finish(new Error('Worker exited: ' + code));
      const onError = error => finish(error);
      const timer = setTimeout(() => finish(new Error('Worker timeout')), timeoutMs);
      worker.on('message', onMessage);
      worker.once('exit', onExit);
      worker.once('error', onError);
    });
  }
  async function command(worker, command, team) {
    const id = randomUUID();
    const response = waitMessage(worker, m => m.id === id);
    worker.send({ id, command, team });
    return (await response).result;
  }
  beforeAll(async () => {
    connection = await mongoose.createConnection(uri, { dbName, serverSelectionTimeoutMS: 10000 }).asPromise();
    const hello = await connection.db.admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== 'isdbgrid') throw new Error('A replica set or sharded cluster is required.');
    const State = connection.model('AuctionState', AuctionState.schema);
    const History = connection.model('Bid', Bid.schema);
    await Promise.all([State.init(), History.init()]);
    await State.create({ roomId: 'ROOM01', activePlayerId: 'p1', auctionStarted: true,
      timerStatus: 'ACTIVE', deadlineAt: new Date(Date.now() + 120000) });
    for (let i = 0; i < 2; i++) {
      const worker = fork(new URL('../test-fixtures/phase6Worker.cjs', import.meta.url), [], {
        env: { ...process.env, PHASE6_TEST_DB: dbName }, stdio: ['ignore', 'ignore', 'ignore', 'ipc']
      });
      workers.push(worker);
      const ready = await waitMessage(worker, m => m.ready);
      ports.push(ready.port);
      const client = connect('http://127.0.0.1:' + ready.port, { transports: ['websocket'], forceNew: true, reconnection: false });
      clients.push(client);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Client timeout')), 10000);
        client.once('ready', () => { clearTimeout(timer); resolve(); });
        client.once('connect_error', error => { clearTimeout(timer); reject(error); });
      });
    }
  }, 60000);
  afterAll(async () => {
    clients.forEach(client => client.close());
    await Promise.allSettled(workers.map(async worker => {
      if (worker.connected) {
        try { await command(worker, 'close'); } finally { if (!worker.killed) worker.kill(); }
      }
    }));
    if (connection) {
      if (connection.name === dbName) await connection.dropDatabase();
      await connection.close();
    }
  }, 30000);
  it('commits one competing bid and its history across processes', async () => {
    const results = await Promise.all(workers.map((worker, i) => command(worker, 'bid', ['A', 'B'][i])));
    expect(results.filter(r => r.accepted)).toHaveLength(1);
    const State = connection.model('AuctionState');
    const History = connection.model('Bid');
    const state = await State.findOne({ roomId: 'ROOM01' }).lean();
    const bids = await History.find({ roomId: 'ROOM01' }).lean();
    expect(bids).toHaveLength(1);
    expect(state.leadingTeam).toBe(bids[0].teamName);
    expect(state.currentBid).toBe(bids[0].amount);
  }, 30000);
  it('delivers a cross-process broadcast and persists fenced updates', async () => {
    const received = Promise.all(clients.map(client => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Broadcast timeout')), 10000);
      client.once('sampleResult', value => { clearTimeout(timer); resolve(value); });
    })));
    await command(workers[0], 'publish', 'result');
    expect(await received).toEqual(['result', 'result']);
    await command(workers[1], 'fence');
    expect((await connection.model('AuctionState').findOne({ roomId: 'ROOM01' }).lean()).soldCount).toBe(1);
  }, 30000);
  it('rejects a superseded coordinator after another process takes over', async () => {
    await command(workers[0], 'hold');
    await connection.db.collection('roomresolutionleases').updateOne({ _id: 'ROOM01' }, { $set: { expiresAt: new Date(0) } });
    await command(workers[1], 'fence');
    const stale = waitMessage(workers[0], m => m.event === 'holdResult');
    await command(workers[0], 'resume');
    expect(await stale).toMatchObject({ committed: false, errorName: 'ExpiredResolutionLeaseError' });
    expect((await connection.model('AuctionState').findOne({ roomId: 'ROOM01' }).lean()).soldCount).toBe(2);
  }, 30000);
  it('takes over after a coordinator exits and reconnects a client to the surviving process', async () => {
    await command(workers[0], 'hold');
    const exited = new Promise(resolve => workers[0].once('exit', resolve));
    workers[0].kill();
    await exited;
    await connection.db.collection('roomresolutionleases').updateOne({ _id: 'ROOM01' }, { $set: { expiresAt: new Date(0) } });
    await command(workers[1], 'fence');
    const state = await connection.model('AuctionState').findOne({ roomId: 'ROOM01' }).lean();
    expect(state.soldCount).toBe(3);
    expect((await connection.db.collection('roomresolutionleases').findOne({ _id: 'ROOM01' })).token).toBeGreaterThan(1);
    clients[0].close();
    const reconnected = connect('http://127.0.0.1:' + ports[1], { transports: ['websocket'], forceNew: true, reconnection: false });
    clients.push(reconnected);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Reconnect timeout')), 10000);
      reconnected.once('ready', () => { clearTimeout(timer); resolve(); });
      reconnected.once('connect_error', error => { clearTimeout(timer); reject(error); });
    });
    const snapshot = await reconnected.timeout(10000).emitWithAck('readState');
    expect(snapshot).toEqual({ revision: state.stateRevision, currentBid: state.currentBid, soldCount: 3 });
  }, 30000);
});
