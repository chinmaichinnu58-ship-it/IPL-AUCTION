# Backend performance report

## Changes

- Snapshot queries now select only fields needed for publication.
- Unchanged snapshots are sent on a ten-second heartbeat instead of every
  one-second poll. A revision or local membership change triggers publication
  on the next poll.
- Player listing reads its three collections concurrently.
- Sold-player listing supports optional bounded pages with a room filter.
  The legacy unpaginated response remains available.
- Bid history shares the bid-state transaction. Its added write and
  transaction overhead have not been benchmarked.
- AI provider requests have a 25-second overall budget and a 12-second
  per-attempt ceiling. A single configured provider may retry one transient
  failure after a short delay.

## Evidence and limits

The snapshot unit test checks that three unchanged polls produce one
publication and that a new connection triggers another. This is a simulated
timer test, not a throughput benchmark. Database polling still occurs every
second for active rooms. The player listing still loads complete collections,
and legacy sold-player requests remain unbounded. No production latency,
memory, database execution plans or load measurements were available.
