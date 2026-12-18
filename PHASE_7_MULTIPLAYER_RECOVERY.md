# Multiplayer recovery

Two independent Node service processes connected to the same isolated replica set, with real Socket.IO clients connected to each. Four process tests passed.

The fixture verified concurrent bid arbitration and persisted bid history, cross-process broadcast delivery, fenced writes, rejection of a superseded coordinator, and takeover after one process was killed. The test explicitly expires the abandoned lease to avoid waiting for the full lease period. A client reconnects to the surviving process and checks the latest persisted revision and values.

These are service-level backend processes using the application's real bid, lease and adapter services. The fixture does not start the complete Express application or run its auction countdown and RTM flow. The sale test separately verifies recovery of a committed sale after simulated queue interruption.

Real full-application restart during active auction and settlement, cross-instance RTM countdown synchronization, complete participant reconnection, and long-running multi-room behavior remain unverified. A single-node replica set does not test database failover.

Run `npx vitest run server/services/phase6ProcessesMongo.test.js server/services/socketDistributionMongo.test.js server/services/phase7SaleMongo.test.js` with `AUCTION_TEST_MONGO_URI` set to an isolated replica set.
