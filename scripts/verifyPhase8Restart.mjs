import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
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
if (!process.env.MONGOD_BIN) throw Error('Set MONGOD_BIN to an isolated local mongod executable');
const mongodBin = resolve(process.env.MONGOD_BIN);
const mongoPort = await freePort(), portA = await freePort(), portB = await freePort();
const db = 'auction_phase8_test_' + randomUUID().replaceAll('-', '');
const data = await mkdtemp(join(tmpdir(), 'ipl-phase8-'));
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
async function participant(base, roomId, teamName, token, managerName) {
  const socket = io(base, { transports: ['websocket'], forceNew: true, reconnection: false });
  sockets.push(socket);
  await new Promise((ok, fail) => { socket.once('connect', ok); socket.once('connect_error', fail); });
  const result = await socket.timeout(10000).emitWithAck('joinRoom', { roomId, teamName, managerName, sessionToken: token });
  if (!result || result.success === false) throw Error('Room join failed: ' + result?.message + ' (' + teamName + ')');
  return socket;
}
const baseA = 'http://127.0.0.1:' + portA, baseB = 'http://127.0.0.1:' + portB;
function backend(port) {
  return start(process.execPath, ['server/index.js'], { MONGO_URI: uri, PORT: String(port), SOCKET_IO_ADAPTER: 'mongo', NODE_ENV: 'test' });
}
let browser, mongoClient;
try {
  const mongod = start(mongodBin, ['--replSet','phase8','--bind_ip','127.0.0.1','--port',String(mongoPort),'--dbpath',data,'--logpath',join(data,'mongo.log')]);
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
  const host = await participant(baseA, roomId, 'RCB', created.sessionToken, 'TestHost');
  const other = await participant(baseB, roomId, 'MI', joined.sessionToken, 'TestManager');
  browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const page = await browser.newPage();
  page.on('pageerror', error => console.log('Browser error:', error.message));
  page.on('console', msg => { if (msg.type() === 'error') console.log('Browser console:', msg.text().slice(0, 300)); });
  page.on('response', response => { if (response.status() >= 400) console.log('Browser response:', response.status(), new URL(response.url()).pathname); });
  await page.addInitScript(({ roomId, token }) => {
    sessionStorage.setItem('ipl_room_code', roomId); sessionStorage.setItem('ipl_session_token', token);
    sessionStorage.setItem('ipl_manager_name', 'TestHost'); sessionStorage.setItem('ipl_user_team', 'RCB'); sessionStorage.setItem('ipl_is_host', 'true');
  }, { roomId, token: created.sessionToken });
  await page.goto(baseA, { waitUntil: 'networkidle' });
  const initialTeam = await mongoClient.db(db).collection('teams').findOne({ roomId, teamName: 'MI' });
  const started = await host.timeout(10000).emitWithAck('hostStartedAuction', roomId);
  if (!started?.success) throw Error('Auction start failed: ' + started?.error);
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
  const rejoined = await participant(baseA, roomId, 'RCB', created.sessionToken, 'TestHost');
  const snapshot = await new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(Error('Snapshot timeout')), 10000);
    rejoined.on('auctionStateSnapshot', value => { if (value.currentBid === second && value.leadingTeam === 'MI') { clearTimeout(timer); ok(value); } });
  });
  if (snapshot.currentBid !== second || snapshot.leadingTeam !== 'MI') throw Error('Snapshot mismatch');
  await page.goto(baseA + '/auction/' + roomId);
  try { await page.getByText(current.name, { exact: false }).first().waitFor({ timeout: 9000 }); }
  catch (error) { console.log('Browser page:', (await page.locator('body').innerText()).slice(0, 500)); throw error; }
  await browser.close(); browser = null;

  for (let i = 0; i < 50; i++) {
    if (await mongoClient.db(db).collection('soldplayers').countDocuments({ roomId, catalogId: current.catalogId })) break;
    await delay(500);
  }
  const saleCount = await mongoClient.db(db).collection('soldplayers').countDocuments({ roomId, catalogId: current.catalogId });
  const team = await mongoClient.db(db).collection('teams').findOne({ roomId, teamName: 'MI' });
  if (saleCount !== 1 || !team?.squad?.some(p => p.playerName === current.name) || team.purse !== initialTeam.purse - second || team.squad.length !== initialTeam.squad.length + 1) throw Error('Sale state mismatch');
  const history = await mongoClient.db(db).collection('bids').countDocuments({ roomId, playerId });
  if (history !== 2) throw Error('Bid history mismatch');
  sockets.forEach(s => s.close());
  await Promise.all([stop(a), stop(b)]);
  a = backend(portA); b = backend(portB);
  await Promise.all([wait(baseA + '/ready', a), wait(baseB + '/ready', b)]);
  const after = await mongoClient.db(db).collection('soldplayers').countDocuments({ roomId, catalogId: current.catalogId });
  if (after !== 1) throw Error('Duplicate sale after backend restart');
  await Promise.all([stop(a), stop(b)]);
  await mongoClient.close();
  await stop(mongod);
  const restartedMongo = start(mongodBin, ['--replSet','phase8','--bind_ip','127.0.0.1','--port',String(mongoPort),'--dbpath',data,'--logpath',join(data,'mongo.log'),'--logappend']);
  mongoClient = null;
  for (let i = 0; i < 60; i++) {
    try { mongoClient = await MongoClient.connect(uri, { serverSelectionTimeoutMS: 1000 }); break; }
    catch { await delay(500); }
  }
  if (!mongoClient) throw Error('Database restart did not recover');
  a = backend(portA); b = backend(portB);
  await Promise.all([wait(baseA + '/ready', a), wait(baseB + '/ready', b)]);
  await participant(baseA, roomId, 'RCB', created.sessionToken, 'TestHost');
  await participant(baseB, roomId, 'MI', joined.sessionToken, 'TestManager');
  const restoredSale = await mongoClient.db(db).collection('soldplayers').countDocuments({ roomId, catalogId: current.catalogId });
  const restoredHistory = await mongoClient.db(db).collection('bids').countDocuments({ roomId, playerId });
  const restoredTeam = await mongoClient.db(db).collection('teams').findOne({ roomId, teamName: 'MI' });
  if (restoredSale !== 1 || restoredHistory !== 2 || !restoredTeam?.squad?.some(p => p.playerName === current.name)) throw Error('Full restart state mismatch');
  console.log('Full database and backend restart recovered');
  console.log(JSON.stringify({ activeProcessRestart: 'passed', bidHistory: history, saleCount,
    backendRestart: 'passed', browserAuctionPlayer: 'visible', snapshot: 'restored' }));
} finally {
  sockets.forEach(s => s.close());
  await browser?.close();
  for (const child of children.reverse()) await stop(child);
  await mongoClient?.close();
  await rm(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}

