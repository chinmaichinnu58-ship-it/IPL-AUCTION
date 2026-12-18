// Isolated service-level integration worker. Never uses the application database name.
const mongoose = require('mongoose');
const http = require('node:http');
const { Server } = require('socket.io');
const { randomUUID } = require('node:crypto');
const AuctionState = require('../models/AuctionState');
const Bid = require('../models/Bid');
const { captureBidState, acceptBidWithHistory } = require('../services/bidAcceptance');
const { configureSocketDistribution } = require('../services/socketDistribution');
const { withRoomResolutionLease, fencedResolutionWrite } = require('../services/roomResolutionLease');

async function main() {
  const dbName = process.env.PHASE6_TEST_DB;
  if (!/^auction_phase6_test_[a-f0-9]{32}$/.test(dbName || '') || !process.env.AUCTION_TEST_MONGO_URI) {
    throw new Error('An isolated test database is required.');
  }
  await mongoose.connect(process.env.AUCTION_TEST_MONGO_URI, { dbName, serverSelectionTimeoutMS: 10000 });
  const server = http.createServer();
  const io = new Server(server);
  await configureSocketDistribution(io, mongoose.connection, 'mongo');
  io.on('connection', socket => {
    socket.join('ROOM01');
    socket.on('readState', async reply => {
      const state = await AuctionState.findOne({ roomId: 'ROOM01' }).lean();
      reply({ revision: state.stateRevision, currentBid: state.currentBid, soldCount: state.soldCount });
    });
    socket.emit('ready');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  process.send({ ready: true, port: server.address().port });
  let resumeHold;
  process.on('message', async ({ id, command, team }) => {
    try {
      let result;
      if (command === 'bid') {
        const state = await AuctionState.findOne({ roomId: 'ROOM01' }).lean();
        result = await acceptBidWithHistory(AuctionState, Bid,
          captureBidState('ROOM01', state, 'p1'),
          { newBid: 2000000, teamName: team, timerLimit: 6,
            deadlineAt: new Date(Date.now() + 60000), operationId: randomUUID() },
          20, 'Player', () => mongoose.startSession());
      } else if (command === 'publish') {
        io.to('ROOM01').emit('sampleResult', team);
        result = true;
      } else if (command === 'fence') {
        result = await withRoomResolutionLease('ROOM01', () =>
          fencedResolutionWrite(session => AuctionState.updateOne({ roomId: 'ROOM01' },
            { $inc: { soldCount: 1 } }, { session })));
      } else if (command === 'hold') {
        let holdResult;
        await withRoomResolutionLease('ROOM01', async () => {
          const waiting = new Promise(resolve => { resumeHold = resolve; });
          process.send({ id, result: true });
          await waiting;
          try {
            await fencedResolutionWrite(session => AuctionState.updateOne({ roomId: 'ROOM01' },
              { $inc: { soldCount: 1 } }, { session }));
            holdResult = { committed: true };
          } catch (error) {
            holdResult = { committed: false, errorName: error.name };
          }
        });
        if (holdResult) process.send({ event: 'holdResult', ...holdResult });
        return;
      } else if (command === 'resume') {
        resumeHold?.();
        result = true;
      } else if (command === 'close') {
        await new Promise(resolve => io.close(resolve));
        await mongoose.disconnect();
        process.send({ id, result: true }, () => process.disconnect());
        return;
      } else throw new Error('Unknown test command.');
      process.send({ id, result: result?.accepted !== undefined ? { accepted: result.accepted } : result });
    } catch (error) { process.send({ id, error: error.name + ': ' + error.message }); }
  });
}
main().catch(error => { process.send?.({ startupError: error.name }); process.exitCode = 1; });
