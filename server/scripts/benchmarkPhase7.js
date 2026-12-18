// Explicitly opt in with AUCTION_TEST_MONGO_URI pointing to an isolated replica set.
const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const http = require('node:http');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const AuctionRoom = require('../models/AuctionRoom');
const AuctionState = require('../models/AuctionState');
const Team = require('../models/Team');
const Bid = require('../models/Bid');
const SoldPlayer = require('../models/SoldPlayer');
const { captureBidState, acceptBidWithHistory } = require('../services/bidAcceptance');
const { publicAuctionSnapshot } = require('../services/auctionSnapshot');
const { roomStates, markSold } = require('../controllers/auction.controller');
const { getSoldPlayers } = require('../controllers/soldplayer.controller');
const { get2026AuctionPlayers } = require('../services/auctionEdition');

function percentiles(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const p = q => Number((sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)] || 0).toFixed(2));
  return { count: sorted.length, p50: p(.5), p95: p(.95), p99: p(.99) };
}
async function timed(samples, work) {
  const start = performance.now();
  try { return await work(); } finally { samples.push(performance.now() - start); }
}
function response() {
  return { code: 200, status(code) { this.code = code; return this; }, set() {}, json(body) { this.body = body; return this; } };
}
async function main() {
  const uri = process.env.AUCTION_TEST_MONGO_URI;
  if (!uri) throw new Error('AUCTION_TEST_MONGO_URI is required.');
  const dbName = 'auction_phase7_bench_' + randomUUID().replaceAll('-', '');
  const player = get2026AuctionPlayers().find(p => p.country && p.country !== 'India');
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10000 });
  const results = [];
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== 'isdbgrid') throw new Error('A replica set or sharded cluster is required.');
    await Promise.all([AuctionRoom.init(), AuctionState.init(), Team.init(), Bid.init(), SoldPlayer.init()]);
    for (const rooms of [1, 4]) {
      const bidMs = [], saleMs = [], snapshotMs = [], pageMs = [], reconnectMs = [];
      let accepted = 0, conflicts = 0, errors = 0;
      const start = performance.now(), cpu = process.cpuUsage(), rss = process.memoryUsage().rss;
      let lastRoom;
      for (let round = 0; round < 10; round++) {
        await Promise.all(Array.from({ length: rooms }, async () => {
          const roomId = randomUUID().toUpperCase();
          lastRoom = roomId;
          await AuctionRoom.create({ roomCode: roomId, edition: '2026-mini', auctionType: 'mini' });
          await Team.create(['A', 'B', 'C', 'D'].map(teamName => ({ roomId, teamName, purse: 100000000 })));
          const state = await AuctionState.create({ roomId, auctionType: 'mini', auctionStarted: true,
            activePlayerId: player._id, timerStatus: 'ACTIVE', deadlineAt: new Date(Date.now() + 60000),
            catalogQueue: [player.serialNumber] });
          const bids = await Promise.all(['A', 'B', 'C', 'D'].map(teamName => timed(bidMs, () =>
            acceptBidWithHistory(AuctionState, Bid, captureBidState(roomId, state, player._id),
              { newBid: 2000000, teamName, timerLimit: 6, deadlineAt: new Date(Date.now() + 60000),
                operationId: randomUUID() }, 20, player.name, () => mongoose.startSession()))));
          accepted += bids.filter(b => b.accepted).length;
          conflicts += bids.filter(b => !b.accepted).length;
          const live = await AuctionState.findOne({ roomId }).lean();
          await timed(snapshotMs, async () => publicAuctionSnapshot(await AuctionState.findOne({ roomId }).lean(), player));
          await AuctionState.updateOne({ roomId }, { $set: { timerStatus: 'EXPIRING', deadlineAt: null } });
          roomStates[roomId] = { players: [player], edition: '2026-mini', auctionType: 'mini', currentIndex: 0,
            unsoldCurrentIndex: 0, auctionStarted: true, isPaused: false, currentBid: live.currentBid,
            leadingTeam: live.leadingTeam, timerStatus: 'EXPIRING' };
          try {
            const res = response();
            await timed(saleMs, () => markSold({ body: { roomId, playerId: player._id,
              teamName: live.leadingTeam, amount: live.currentBid }, app: { get: () => undefined } }, res));
            if (res.code !== 200) errors++;
          } finally { delete roomStates[roomId]; }
        }));
      }
      // A separate list with 500 records makes the pagination sample meaningful.
      const pageRoom = ('PAGE' + randomUUID().replaceAll('-', '')).toUpperCase();
      await SoldPlayer.insertMany(Array.from({ length: 500 }, (_, i) => ({
        roomId: pageRoom, playerName: 'Fixture ' + i, teamName: 'A', soldPrice: 2000000
      })));
      for (let i = 0; i < 10; i++) {
        const res = response();
        await timed(pageMs, () => getSoldPlayers({ query: { roomId: pageRoom, page: 2, limit: 50 } }, res));
        if (res.code !== 200 || res.body.length !== 50) errors++;
      }
      const server = http.createServer(), io = new Server(server);
      io.on('connection', socket => socket.on('snapshot', async ack => {
        const state = await AuctionState.findOne({ roomId: lastRoom }).lean();
        ack(publicAuctionSnapshot(state, player));
      }));
      await new Promise(ok => server.listen(0, '127.0.0.1', ok));
      try {
        for (let i = 0; i < 10; i++) await timed(reconnectMs, async () => {
          const socket = connect('http://127.0.0.1:' + server.address().port, {
            forceNew: true, transports: ['websocket'], reconnection: false });
          try {
            await new Promise((ok, fail) => { socket.once('connect', ok); socket.once('connect_error', fail); });
            await socket.timeout(5000).emitWithAck('snapshot');
          } finally { socket.close(); }
        });
      } finally { await new Promise(ok => io.close(ok)); }
      const usage = process.cpuUsage(cpu);
      results.push({ rooms, rounds: 10, biddersPerRoom: 4, accepted, conflicts, errors,
        bidMs: percentiles(bidMs), saleMs: percentiles(saleMs), snapshotReadMs: percentiles(snapshotMs),
        soldPageMs: percentiles(pageMs), reconnectSnapshotMs: percentiles(reconnectMs),
        elapsedMs: Math.round(performance.now() - start), cpuMs: Math.round((usage.user + usage.system) / 1000),
        rssStartMiB: Math.round(rss / 1048576), rssEndMiB: Math.round(process.memoryUsage().rss / 1048576) });
    }
    console.log(JSON.stringify({ node: process.version, platform: process.platform, results }, null, 2));
  } finally {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}
main().catch(error => { console.error(error.name + ': ' + error.message); process.exitCode = 1; });
