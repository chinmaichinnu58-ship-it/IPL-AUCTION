# Database reliability

Existing bid acceptance commits state and bid history in a transaction. Existing trade and custom retention services use transactions, and settlement recovery uses room leases and fenced writes. These code paths were examined, but actual committed and rolled-back documents could not be checked without MongoDB.

The RTM timer now derives remaining time from a persisted deadline. Phase transitions acquire the room resolution lease and condition their writes on the observed session and phase. Legacy active sessions get a deadline derived from their stored remaining time. A failed resolution can reset the decision window as before. Real concurrent transitions and interruption recovery remain unverified.

## Historical reconciliation

Run against a JSON export with `node server/scripts/reconcileRetention.js --input input.json`, or use `--room CODE` with `RECONCILIATION_MONGO_URI` set to an authorized replica-set connection. Database reads use a snapshot transaction. No write or correction command exists.

Input contains `room`, `teams`, optional `trades`, and optional `ledger`. An external ledger can also be passed with `--ledger ledger.json`. Ledger fields are `completeRetention`, `completePurse`, `openingBalances` keyed by team name, and `entries` with unique `id`, `roomId`, `teamName`, `playerId`, `kind` and signed integer INR `delta`. Retention kinds are `RETENTION_DEBIT`, `RETENTION_REFUND` and `RETENTION_CORRECTION`. Include all purse movements for a complete purse comparison.

Reports flag price differences, missing or duplicate identities, current ownership differences, retention ledger differences and purse differences when sufficient evidence exists. Current ownership may reflect later transfers. Without a complete external ledger, actual historical deductions and refunds remain unknown. Completeness is an operator assertion. Retain reports securely and review source evidence before any separately approved correction.

Six isolated reconciliation tests passed. Historical production records were not accessed.

## Verification

Set `AUCTION_TEST_MONGO_URI` to an isolated replica-set URI and run `npx vitest run server/services/auctionPhaseOne.test.js server/services/phaseTwoMongo.test.js server/services/roomResolutionMongo.test.js`. Nine existing MongoDB tests and one new retention rollback case were skipped. Coverage includes bid history rollback, competing bids, trade rollback, retention retry, retention rollback and lease fencing. Full sale failure injection and interrupted sale settlement still require dedicated integration coverage and execution.

The environment had no configured test URI, no mongod executable and no running Docker engine. An attempt to obtain the official MongoDB Windows archive stalled and was stopped. No replica set was started.
