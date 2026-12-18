# Phase 3.1 reliability notes

## Coordination

MongoDB stores auction state and room resolution leases. Lease records retain
their increasing token after release. Protected writes touch the lease record
inside the same MongoDB transaction as the write. A takeover writes the same
record, so it conflicts with an older transaction. Expired or superseded
tokens cannot begin a protected write.

This covers the guarded settlement and recovery paths. It does not make every
host action, trade, or background task transactional. Review and integration
testing of those paths remain necessary before running multiple instances.

## Event delivery

The existing snapshot publisher reads persisted auction state for locally
connected rooms. Other Socket.IO events still use the local adapter. No
shared adapter is installed. The attempt to obtain the Socket.IO MongoDB
adapter could not complete, and the package was unavailable in the local
cache.

The Socket.IO MongoDB adapter is a candidate for distributing room broadcasts
through the existing database. It requires MongoDB change streams, available
on replica sets and sharded clusters. It would need to be initialized on each
instance against the same adapter collection after connecting to MongoDB.
Local snapshot publication should remain local to avoid duplicate broadcasts.
An adapter alone does not coordinate application state or timers.

## Deployment and verification

Use persistent Node.js processes and a shared MongoDB deployment supporting
transactions. Socket.IO HTTP polling needs session affinity across a load
balancer. WebSocket-only connections do not need polling affinity.

Before enabling multiple instances, verify event delivery, host controls,
reconnection, concurrent settlement and crash recovery against a real
replica set and separate server processes. The unit tests do not establish
these guarantees.
