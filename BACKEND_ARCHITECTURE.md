# Backend architecture

## Entry point and data flow

`server/index.js` starts Express and Socket.IO on one HTTP server after
connecting Mongoose. Express routes delegate to controllers. Controllers use
models and services for room, squad, trade, retention and analysis workflows.
Socket handlers coordinate live auction actions and local timers.

MongoDB stores `AuctionRoom`, `AuctionState`, teams, bids, sales, unsold
players, trades and franchise exit records. Auction state carries the active
player, bid, deadline and a revision. Bid acceptance compares the persisted
state in an atomic update and records bid history in the same transaction.
Settlement uses transactions for sale and squad
changes. Per-room resolution leases provide fencing for guarded writes.

## Main modules

| Module | Responsibility |
|---|---|
| `controllers/auction.controller.js` | Auction setup, player progression and settlement |
| `services/bidAcceptance.js`, `bidRules.js` | Bid comparison and increments |
| `services/roomResolutionLease.js` | Lease acquisition, fencing and tracked resolution drain |
| `services/auctionSnapshot.js` | Local publication of persisted auction snapshots |
| `services/socketDistribution.js` | Optional MongoDB Socket.IO adapter |
| `controllers/trade.controller.js`, `services/squadIdentity.js` | Trade transactions and squad calculations |
| `services/retentionSettlement.js`, `retention/RTMEngine.js` | Retention and RTM settlement |
| `services/lineupService.js` | Playing XI validation |
| `controllers/franchiseExit.controller.js`, `services/franchiseAnalysis.js` | Franchise exit workflow and AI analysis |
| `services/backendLifecycle.js`, `backgroundJobs.js` | Readiness, operational logs and tracked background work |

## Realtime and recovery

The default adapter is local. Shared mode distributes broadcasts via MongoDB
change streams. Snapshot publication remains local and uses persisted
revisions, a narrow projection and periodic heartbeat. Room timers and some
host state remain process-local, so adapter configuration alone does not
establish multi-instance correctness.

The recovery sweep examines persisted expired or resolving auctions.
Shutdown stops local scheduling and drains tracked resolution and franchise
exit work before disconnecting MongoDB. Other asynchronous work and crash
recovery still require integration verification.
