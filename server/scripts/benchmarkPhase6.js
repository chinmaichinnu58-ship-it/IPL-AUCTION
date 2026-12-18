// Local synthetic transport and snapshot benchmark. No database is accessed.
const http = require('node:http');
const { performance } = require('node:perf_hooks');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');
const { publicAuctionSnapshot } = require('../services/auctionSnapshot');

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = p => Number((sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] || 0).toFixed(3));
  return { p50: percentile(.5), p95: percentile(.95), p99: percentile(.99) };
}

async function scenario(roomCount, iterations) {
  const server = http.createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(publicAuctionSnapshot({ roomId: 'ROOM1', stateRevision: 1,
      activePlayerId: 'p1', currentBid: 20000000, timerStatus: 'ACTIVE' }, { playerName: 'Player' })));
  });
  const io = new Server(server);
  io.on('connection', socket => {
    socket.join(socket.handshake.auth.room);
    socket.emit('ready');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  const clients = [], pending = new Map(), socketMs = [], httpMs = [];
  const cpuStart = process.cpuUsage(), memoryStart = process.memoryUsage().rss, start = performance.now();
  let errors = 0;
  try {
    for (let r = 0; r < roomCount; r++) for (let c = 0; c < 4; c++) {
      const client = connect(url, { auth: { room: 'ROOM' + r }, transports: ['websocket'], forceNew: true, reconnection: false });
      clients.push(client);
      client.on('sample', id => {
        const entry = pending.get(id);
        if (entry && --entry.remaining === 0) {
          clearTimeout(entry.timeout);
          pending.delete(id);
          socketMs.push(performance.now() - entry.start);
          entry.resolve();
        }
      });
      await new Promise((resolve, reject) => {
        client.once('ready', resolve);
        client.once('connect_error', reject);
      });
    }
    for (let i = 0; i < iterations; i++) {
      await Promise.all(Array.from({ length: roomCount }, (_, r) => new Promise(resolve => {
        const id = r + ':' + i;
        const timeout = setTimeout(() => { pending.delete(id); errors++; resolve(); }, 3000);
        pending.set(id, { remaining: 4, start: performance.now(), timeout, resolve });
        io.to('ROOM' + r).emit('sample', id);
      })));
    }
    for (let i = 0; i < iterations; i++) {
      await Promise.all(Array.from({ length: 4 }, async () => {
        const t = performance.now();
        try { const response = await fetch(url); if (!response.ok) errors++; await response.json(); httpMs.push(performance.now() - t); }
        catch { errors++; }
      }));
    }
    const elapsed = performance.now() - start, cpu = process.cpuUsage(cpuStart);
    return { rooms: roomCount, clientsPerRoom: 4, iterations, socketBroadcasts: socketMs.length,
      socketAllRecipientsMs: stats(socketMs), syntheticHttpRequests: httpMs.length, syntheticHttpMs: stats(httpMs),
      errors, elapsedMs: Math.round(elapsed), broadcastsPerSecond: Math.round(socketMs.length / (elapsed / 1000)),
      cpuMs: Math.round((cpu.user + cpu.system) / 1000), rssStartMiB: Math.round(memoryStart / 1048576),
      rssEndMiB: Math.round(process.memoryUsage().rss / 1048576) };
  } finally {
    clients.forEach(client => client.close());
    for (const entry of pending.values()) clearTimeout(entry.timeout);
    await new Promise(resolve => io.close(resolve));
  }
}

(async () => {
  const iterations = Number(process.argv[2] || 100);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > 10000) throw new Error('Use 1–10000 iterations.');
  console.log(JSON.stringify({ node: process.version, platform: process.platform, arch: process.arch,
    scope: 'single-process loopback synthetic HTTP and Socket.IO; no database', 
    scenarios: [await scenario(1, iterations), await scenario(4, iterations)] }, null, 2));
})().catch(error => { console.error(error.message); process.exitCode = 1; });
