# Performance verification

The Phase 6 script measured two synthetic loopback scenarios in one process, with four Socket.IO clients per room. It reported p50, p95 and p99, CPU and RSS. It did not use MongoDB or independent backend processes and cannot establish application bottlenecks.

The new `server/scripts/benchmarkPhase7.js` uses an isolated replica set, actual bid and sale services, snapshot reads, the sold-player pagination controller and local Socket.IO reconnects. It runs ten rounds with one or four concurrent rooms and four competing bidders per room. Pagination uses 500 fixture records. The reconnect endpoint is a service harness, not the full application.

Windows x64, Node v24.18.0, MongoDB 8.0.12 single-node replica set. One observed successful run, milliseconds shown as p50 / p95 / p99.

| Workload | One room | Four rooms |
|---|---|---|
| Bid attempt | 18.23 / 49.71 / 54.44 | 35.60 / 110.31 / 130.47 |
| Sale | 73.93 / 130.27 / 130.27 | 100.07 / 242.56 / 244.24 |
| Snapshot read | 1.43 / 3.69 / 3.69 | 2.84 / 6.10 / 8.28 |
| Sold page | 3.74 / 7.20 / 7.20 | 2.14 / 10.50 / 10.50 |
| Reconnect and snapshot | 6.52 / 28.24 / 28.24 | 3.46 / 6.15 / 6.15 |

One room had 10 accepted bids and 30 conflicts. Four rooms had 40 accepted bids and 120 conflicts. Both scenarios had zero errors. Elapsed time was 1815 / 2340 ms, CPU 1297 / 2172 ms, and RSS 87→112 / 112→121 MiB respectively.

Run `node server/scripts/benchmarkPhase7.js` with `AUCTION_TEST_MONGO_URI` set to an isolated replica set. The script creates and drops a unique benchmark database.

Sale and bid tails grew under concurrent rooms in this sample. The benchmark does not isolate the cause, measure full network deployments or establish production capacity. Small sample sizes make tail estimates particularly noisy.

The first benchmark run reported pagination errors caused by lowercase fixture room codes. The fixture was corrected and the measurements above come from the subsequent run.
