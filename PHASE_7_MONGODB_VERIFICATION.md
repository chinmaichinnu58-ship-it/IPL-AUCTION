# MongoDB verification

The local test environment used MongoDB 8.0.12, a single-node replica set on loopback and Node v24.18.0 on Windows. Test suites used uniquely named databases and removed them afterward. No production data was used.

The original 12 tests were skipped because `AUCTION_TEST_MONGO_URI` was unset. Each suite requires a transaction-capable replica set or sharded cluster. The two-process adapter also needs MongoDB change streams.

| File and scenario | Initial outcome | Final outcome |
|---|---|---|
| auctionPhaseOne, bid history rollback and commit | Pass | Pass |
| auctionPhaseOne, competing updates and deadline | Pass | Pass |
| phaseTwoMongo, concurrent trade approvals | Fail, cash fixture did not enable cash trades | Pass |
| phaseTwoMongo, rejection and cancellation | Pass | Pass |
| phaseTwoMongo, trade rollback | Pass | Pass |
| phaseTwoMongo, retention retry and competing ownership | Pass | Pass |
| phaseTwoMongo, retention rollback | Pass | Pass |
| roomResolutionMongo, superseded lease | Pass | Pass |
| roomResolutionMongo, fence rollback | Fail, insertion omitted zero write serial | Pass |
| socketDistributionMongo, cross-server delivery | Pass | Pass |
| phase6ProcessesMongo, competing bids | Pass | Pass |
| phase6ProcessesMongo, broadcast and fenced write | Pass | Pass |

The final suite also passed five newly added tests across the process and sale suites. Sale tests verify committed ownership and purse, rollback on a failed team save, and recovery after a committed sale when queue advancement fails. The recovery test simulates interruption and rehydration inside the service process.

To repeat, set `AUCTION_TEST_MONGO_URI` to an isolated replica-set URI and run `npx vitest run server/services/auctionPhaseOne.test.js server/services/phaseTwoMongo.test.js server/services/roomResolutionMongo.test.js server/services/socketDistributionMongo.test.js server/services/phase6ProcessesMongo.test.js server/services/phase7SaleMongo.test.js`.

Use a disposable cluster with permission to create and drop the uniquely named test databases. The local executable and database files were temporary.

## Historical reconciliation

Eight fixture tests passed, including duplicate deductions, missing and incorrect refunds, ownership, legacy identity and repeatability. The tool has no correction command. A complete external ledger is still needed to establish historical financial effects. No production records were inspected.
