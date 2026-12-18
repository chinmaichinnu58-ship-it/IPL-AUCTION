const { createAdapter } = require('@socket.io/mongo-adapter');

async function configureSocketDistribution(io, connection, mode = process.env.SOCKET_IO_ADAPTER || 'memory') {
  if (mode === 'memory') return 'memory';
  if (mode !== 'mongo') throw new Error('Unsupported SOCKET_IO_ADAPTER value.');
  const db = connection.db;
  const topology = await db.admin().command({ hello: 1 });
  if (!topology.setName && topology.msg !== 'isdbgrid') {
    throw new Error('The MongoDB Socket.IO adapter requires a replica set or sharded cluster.');
  }
  const collection = db.collection('socket_io_adapter_events');
  await collection.createIndex({ createdAt: 1 }, { expireAfterSeconds: 3600 });
  io.adapter(createAdapter(collection, { addCreatedAtField: true }));
  return 'mongo';
}

module.exports = { configureSocketDistribution };
