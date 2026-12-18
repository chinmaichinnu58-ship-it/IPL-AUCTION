# Local performance benchmark

Command `node server/scripts/benchmarkPhase6.js 100`.

Environment Windows x64, Node v24.18.0. Single process on loopback, four Socket.IO clients per room, 100 iterations. HTTP serves a synthetic snapshot response. Socket latency measures elapsed time until all four recipients receive the event. HTTP uses four concurrent requests. Numbers are one observed run in milliseconds.

| Rooms | Socket p50 / p95 / p99 | HTTP p50 / p95 / p99 | Broadcasts | HTTP requests | Errors |
|---:|---|---|---:|---:|---:|
| 1 | 0.596 / 2.094 / 4.234 | 9.096 / 44.468 / 117.037 | 100 | 400 | 0 |
| 4 | 1.271 / 28.773 / 62.084 | 9.539 / 64.766 / 120.400 | 400 | 400 | 0 |

| Rooms | Total elapsed ms | CPU ms | RSS start / end MiB | Broadcasts per second over total run |
|---:|---:|---:|---|---:|
| 1 | 1835 | 969 | 88 / 104 | 55 |
| 4 | 2686 | 922 | 105 / 112 | 149 |

The total duration includes HTTP work and client setup, so the last column is not isolated Socket.IO throughput. RSS includes both client and server and is not a memory leak measurement.

No MongoDB, real bids, settlement, AI provider, pagination, reconnect workload or production traffic was measured. Database query plans, transaction latency and production scaling require an isolated deployment and representative data.
