const fs = require('node:fs/promises');
const { parseArgs } = require('node:util');
const mongoose = require('mongoose');
const { reconcileRetention } = require('../services/retentionReconciliation');

async function readJson(path) { return JSON.parse(await fs.readFile(path, 'utf8')); }

async function readRoom(uri, roomId) {
  const connection = await mongoose.createConnection(uri, {
    autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000
  }).asPromise();
  let session;
  let data;
  try {
    session = await connection.startSession();
    await session.withTransaction(async () => {
      const room = await connection.db.collection('auctionrooms').findOne({ roomCode: roomId }, {
        session, projection: { roomCode: 1, edition: 1, auctionType: 1, retentionMode: 1 }
      });
      if (!room) throw new Error('Room not found.');
      const teams = await connection.db.collection('teams').find({ roomId }, {
        session, projection: { teamName: 1, purse: 1, retentionCost: 1, retentionSelection: 1, retainedPlayers: 1, squad: 1 }
      }).toArray();
      const trades = await connection.db.collection('trades').find({ roomId, status: 'accepted' }, {
        session, projection: { status: 1, offeredPlayers: 1, requestedPlayers: 1 }
      }).toArray();
      data = { room, teams, trades };
    }, { readConcern: { level: 'snapshot' } });
    return data;
  } finally {
    await session?.endSession();
    await connection.close();
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    input: { type: 'string' }, room: { type: 'string' }, ledger: { type: 'string' }
  } });
  if (Boolean(values.input) === Boolean(values.room)) throw new Error('Provide exactly one of --input or --room.');
  let data;
  if (values.input) data = await readJson(values.input);
  else {
    if (!process.env.RECONCILIATION_MONGO_URI) throw new Error('RECONCILIATION_MONGO_URI is required for database reads.');
    data = await readRoom(process.env.RECONCILIATION_MONGO_URI, values.room.trim().toUpperCase());
  }
  if (!data?.room?.roomCode || !Array.isArray(data.teams)) throw new Error('Input must contain room and teams.');
  if (values.ledger) data.ledger = await readJson(values.ledger);
  process.stdout.write(JSON.stringify(reconcileRetention(data), null, 2) + '\n');
}

if (require.main === module) main().catch(error => {
  // Do not print driver errors, connection strings or input contents.
  console.error('Reconciliation failed. Check input, configuration and replica-set availability.');
  process.exitCode = 1;
});

module.exports = { readRoom };
