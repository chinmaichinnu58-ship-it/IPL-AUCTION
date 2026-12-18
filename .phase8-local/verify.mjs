import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
const require = createRequire(import.meta.url);
const { MongoClient } = require('mongoose').mongo;
const { io } = require('socket.io-client');
const { chromium } = require('@playwright/test');
const delay = ms => new Promise(ok => setTimeout(ok, ms));
async function freePort() {
  const server = createServer();
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  const port = server.address().port;
  await new Promise(ok => server.close(ok));
  return port;
}
const mongoPort = await freePort(), portA = await freePort(), portB = await freePort(), webPort = await freePort();
const db = 'auction_phase8_test_' + randomUUID().replaceAll('-', '');
const root = resolve('.phase8-local'), data = await mkdtemp(join(root, 'db-'));
const uri = 'mongodb://127.0.0.1:' + mongoPort + '/' + db + '?replicaSet=phase8';
const children = [], sockets = [];
function start(exe, args, env = {}) {
  const child = spawn(exe, args, { windowsHide: true, stdio: 'ignore', env: { ...process.env, ...env } });
  children.push(child);
  return child;
}
async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise(ok => child.once('exit', ok));
  child.kill();
  await exited;
}
async function wait(url, child) {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null || child.signalCode !== null) throw Error('Process exited before readiness');
    try { if ((await fetch(url, { signal: AbortSignal.timeout(1000) })).ok) return; } catch { /* Starting. */ }
    await delay(250);
  }
  throw Error('Readiness timed out');
}
async function post(base, path, body) {
  const r = await fetch(base + '/api' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw Error(path + ' returned ' + r.status);
  return data;
}
async function participant(base, roomId, teamName, token) {
  const socket = io(base, { transports: ['websocket'], forceNew: true, reconnection: false });
  sockets.push(socket);
  await new Promise((ok, fail) => { socket.once('connect', ok); socket.once('connect_error', fail); });
  const result = await socket.timeout(10000).emitWithAck('joinRoom', { roomId, teamName, managerName: teamName, sessionToken: token });
  if (!result) throw Error('Join did not return a result');
  return socket;
}
const baseA = 'http://127.0.0.1:' + portA, baseB = 'http://127.0.0.1:' + portB;
function backend(port) {
  return start(process.execPath, ['server/index.js'], { MONGO_URI: uri, PORT: String(port), SOCKET_IO_ADAPTER: 'mongo', NODE_ENV: 'test' });
}
let browser, mongoClient;
try {
  const mongod = start(join(root, 'mongod.exe'), ['--replSet','phase8','--bind_ip','127.0.0.1','--port',String(mongoPort),'--dbpath',data,'--logpath',join(data,'mongo.log')]);
  for (let i = 0; i < 40; i++) {
    try { mongoClient = await MongoClient.connect('mongodb://127.0.0.1:' + mongoPort + '/?directConnection=true', { serverSelectionTimeoutMS: 1000 }); break; }
    catch { await delay(250); }
  }
  if (!mongoClient) throw Error('Local MongoDB unavailable');
  await mongoClient.db('admin').command({ replSetInitiate: { _id: 'phase8', members: [{ _id: 0, host: '127.0.0.1:' + mongoPort }] } });
  for (let i = 0; i < 40 && !(await mongoClient.db('admin').command({ hello: 1 })).isWritablePrimary; i++) await delay(500);
  await mongoClient.close();
  mongoClient = await MongoClient.connect(uri, { serverSelectionTimeoutMS: 10000 });
  let a = backend(portA), b = backend(portB);
  await Promise.all([wait(baseA + '/ready', a), wait(baseB + '/ready', b)]);
  const created = await post(baseA, '/start', { hostTeam: 'RCB', managerName: 'TestHost', auctionType: 'mini',
    edition: '2026-mini', miniPursePolicy: '125cr-minus-retained', timerLimit: 10, roomName: 'Isolated restart test' });
  const roomId = created.roomId;
  const joined = await post(baseB, '/claim-team', { roomId, teamName: 'MI', managerName: 'TestManager' });
  const host = await participant(baseA, roomId, 'RCB', created.sessionToken);
  const other = await participant(baseB, roomId, 'MI', joined.sessionToken);
  const started = await host.timeout(10000).emitWithAck('hostStartedAuction', roomId);
  if (!started?.success) throw Error('Auction start failed');
  const state = () => mongoClient.db(db).collection('auctionstates').findOne({ roomId });
  const initial = await state();
  await host.timeout(10000).emitWithAck('arenaReady', { roomId, playerId: initial.activePlayerId });
  const playerId = (await state()).activePlayerId;
  const current = await (await fetch(baseA + '/api/current/' + roomId)).json();
  const first = Number(current.basePrice) * 100000;
  const bid = await host.timeout(10000).emitWithAck('bidMade', { roomId, teamName: 'RCB', playerId, newBid: first });
  if (!bid?.success) throw Error('First bid failed');
  await stop(a);
  const second = first + (first < 10000000 ? 2000000 : first < 100000000 ? 5000000 : 10000000);
  const bid2 = await other.timeout(10000).emitWithAck('bidMade', { roomId, teamName: 'MI', playerId, newBid: second });
  if (!bid2?.success) throw Error('Bid on surviving backend failed');
  a = backend(portA);
  await wait(baseA + '/ready', a);
  const rejoined = await participant(baseA, roomId, 'RCB', created.sessionToken);
  const snapshot = await new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(Error('Snapshot timeout')), 10000);
    rejoined.on('auctionStateSnapshot', value => { clearTimeout(timer); ok(value); });
  });
  if (snapshot.currentBid !== second || snapshot.leadingTeam !== 'MI') throw Error('Snapshot mismatch');
  const web = start(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'client', '--host','127.0.0.1','--port',String(webPort),'--strictPort'], {
    VITE_API_URL: baseA + '/api', VITE_SOCKET_URL: baseA
  });
  await wait('http://127.0.0.1:' + webPort, web);
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.addInitScript(({ roomId, token }) => {
    sessionStorage.setItem('ipl_room_code', roomId); sessionStorage.setItem('ipl_session_token', token);
    sessionStorage.setItem('ipl_user_team', 'RCB'); sessionStorage.setItem('ipl_is_host', 'true');
  }, { roomId, token: created.sessionToken });
  await page.goto('http://127.0.0.1:' + webPort + '/auction/' + roomId);
  await page.getByText(current.name, { exact: false }).first().waitFor({ timeout: 20000 });
  await browser.close(); browser = null;
  for (let i = 0; i < 50; i++) {
    if (await mongoClient.db(db).collection('soldplayers').countDocuments({ roomId, catalogId: current.catalogId })) break;
    await delay(500);
  }
  const saleCount = await mongoClient.db(db).collection('soldplayers').countDocuments({ roomId, catalogId: current.catalogId });
  const team = await mongoClient.db(db).collection('teams').findOne({ roomId, teamName: 'MI' });
  if (saleCount !== 1 || !team?.squad?.some(p => p.playerName === current.name)) throw Error('Sale state mismatch');
  const history = await mongoClient.db(db).collection('bids').countDocuments({ roomId, playerId });
  if (history !== 2) throw Error('Bid history mismatch');
  sockets.forEach(s => s.close());
  await Promise.all([stop(a), stop(b)]);
  a = backend(portA); b = backend(portB);
  await Promise.all([wait(baseA + '/ready', a), wait(baseB + '/ready', b)]);
  const after = await mongoClient.db(db).collection('soldplayers').countDocuments({ roomId, catalogId: current.catalogId });
  if (after !== 1) throw Error('Duplicate sale after backend restart');
  console.log(JSON.stringify({ activeProcessRestart: 'passed', bidHistory: history, saleCount,
    backendRestart: 'passed', browserAuctionPlayer: 'visible', snapshot: 'restored' }));
} finally {
  sockets.forEach(s => s.close());
  await browser?.close();
  for (const child of children.reverse()) await stop(child);
  await mongoClient?.close();
}
