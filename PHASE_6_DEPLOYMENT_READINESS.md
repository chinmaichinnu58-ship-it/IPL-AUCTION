# Deployment readiness

**PARTIALLY IMPLEMENTED — substantial work completed, critical verification outstanding.**

Use a MongoDB replica set or sharded cluster supporting transactions. Configure `SOCKET_IO_ADAPTER=mongo` for multiple instances. The readiness endpoint now checks database connectivity and transaction-capable topology. It does not independently prove adapter event delivery or successful settlement.

For isolated verification, set `AUCTION_TEST_MONGO_URI` to the test cluster URI and run the functional integration files listed in the database and multiplayer reports. Never point test commands at production. Use `npm run test:e2e` for the existing browser smoke test and `node server/scripts/benchmarkPhase6.js 100` for the local benchmark.

Before deployment, verify full application restart, interrupted settlement, rollback and reconnection in a production-like isolated environment. Verify graceful shutdown with active work and validate backups and restoration through the operator's deployment process. Security assessment remains outstanding.

Startup awaits database connection and adapter configuration. Shutdown stops local jobs and drains tracked resolutions before disconnecting. Its 35-second deadline can terminate the process with work outstanding, making recovery verification essential.
