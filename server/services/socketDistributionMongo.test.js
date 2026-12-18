import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const { configureSocketDistribution } = require('./socketDistribution');
const uri = process.env.AUCTION_TEST_MONGO_URI;
const dbName = 'auction_socket_test_' + randomUUID().replaceAll('-', '');

describe.skipIf(!uri)('MongoDB Socket.IO distribution', () => {
  const servers = [];
  const clients = [];
  beforeAll(async () => {
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10000 });
    for (let i = 0; i < 2; i++) {
      const http = createServer();
      const io = new Server(http);
      servers.push(io);
      await configureSocketDistribution(io, mongoose.connection, 'mongo');
      io.on('connection', socket => {
        socket.join('ROOM01');
        socket.emit('ready');
      });
      await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
      const client = connect('http://127.0.0.1:' + http.address().port, {
        transports: ['websocket'], forceNew: true, reconnection: false
      });
      clients.push(client);
      await new Promise((resolve, reject) => {
        client.once('ready', resolve);
        client.once('connect_error', reject);
      });
    }
  }, 30000);
  afterAll(async () => {
    clients.forEach(client => client.close());
    await Promise.all(servers.map(io => new Promise(resolve => io.close(resolve))));
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  it('delivers an auction event to a client on another server', async () => {
    const received = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Broadcast timed out')), 5000);
      clients[1].once('auctionUpdate', data => { clearTimeout(timeout); resolve(data); });
    });
    servers[0].to('ROOM01').emit('auctionUpdate', { revision: 2 });
    await expect(received).resolves.toEqual({ revision: 2 });
  });
});
