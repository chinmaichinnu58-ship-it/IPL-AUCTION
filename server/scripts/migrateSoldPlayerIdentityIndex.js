// One-time, non-destructive index migration for catalog-ID based sale identity.
// This script preserves all sale documents and aborts if the new key is ambiguous.
require('dotenv').config();
const mongoose = require('mongoose');

async function migrate() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  const collection = mongoose.connection.db.collection('soldplayers');
  const unsoldCollection = mongoose.connection.db.collection('unsoldplayers');
  const collisions = await collection.aggregate([
    { $match: { catalogId: { $type: 'number' } } },
    { $group: { _id: { roomId: '$roomId', catalogId: '$catalogId' }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 20 }
  ]).toArray();
  if (collisions.length) {
    throw new Error(`Found duplicate room/catalog sale keys; no indexes were changed: ${JSON.stringify(collisions)}`);
  }
  const unsoldCollisions = await unsoldCollection.aggregate([
    { $match: { catalogId: { $type: 'number' } } },
    { $group: { _id: { roomId: '$roomId', catalogId: '$catalogId' }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 20 }
  ]).toArray();
  if (unsoldCollisions.length) {
    throw new Error(`Found duplicate room/catalog unsold keys; no indexes were changed: ${JSON.stringify(unsoldCollisions)}`);
  }

  await collection.createIndex(
    { roomId: 1, catalogId: 1 },
    { name: 'roomId_1_catalogId_1', unique: true, partialFilterExpression: { catalogId: { $type: 'number' } } }
  );
  await unsoldCollection.createIndex(
    { roomId: 1, catalogId: 1 },
    { name: 'roomId_1_catalogId_1', unique: true, partialFilterExpression: { catalogId: { $type: 'number' } } }
  );
  const indexes = await collection.indexes();
  const legacy = indexes.find(index => index.name === 'roomId_1_playerName_1' && index.unique);
  if (legacy) await collection.dropIndex(legacy.name);
  console.log('Sold and unsold identity indexes now use catalog IDs. No auction records were changed.');
}

migrate()
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try { await mongoose.disconnect(); } catch {}
  });
