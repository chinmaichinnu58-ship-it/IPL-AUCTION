# Backend database report

MongoDB is the persistent source of truth. Mongoose models cover auction
rooms and state, teams, players, statistics, sales, unsold players, trades,
franchise exits and ratings.

## Existing indexes and transactions

- Auction room codes and auction state room IDs are unique.
- Teams and franchise exits have room/team compound uniqueness.
- Sales and unsold records have partial unique room/catalog indexes.
- Trades have a room/status/creation-time index.
- Franchise exits have a status/retry-time index.

Sale, RTM, trade and custom retention code uses MongoDB transactions. The
resolution lease is touched in guarded transactions to arbitrate takeovers.
Live bid acceptance writes the state and bid history in one transaction.
Actual index presence and transaction behavior were not verified against a
running database.

## Repairs

Custom retention now refunds the previous recorded cost before deducting
the newly calculated cost. Tests cover initial selection, changes and
clearing. Snapshot reads use a narrower projection. Optional sold-player
pagination uses stable ID ordering.

No migration or production data correction was run. Historical retention
balances may need separate reconciliation against recorded transactions.
No index definitions were added in this pass.
