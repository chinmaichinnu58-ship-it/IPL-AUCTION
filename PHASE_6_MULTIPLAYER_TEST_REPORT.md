# Multiplayer verification

The existing MongoDB adapter and room lease services remain in use. The RTM clock now uses an absolute deadline shared by instances and emits ticks to local sockets. Phase changes use leased conditional writes. Three deadline unit tests passed.

The new opt-in process fixture starts two independent Node service processes using the real bid, lease and MongoDB adapter services. It checks competing bids and persisted history, cross-process delivery and a fenced update. It is a service harness, not the complete application server.

Run `npx vitest run server/services/phase6ProcessesMongo.test.js server/services/socketDistributionMongo.test.js` with `AUCTION_TEST_MONGO_URI` set to an isolated replica-set URI. All three tests were skipped because the URI was unset. The fixtures create uniquely named test databases and remove them afterward.

Full application process restart during settlement, coordinator termination and participant reconnection across instances remain unverified. No live multiplayer result is claimed.
