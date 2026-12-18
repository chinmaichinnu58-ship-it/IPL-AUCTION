# Final test report

## Executed

| Check | Result |
|---|---|
| Functional Vitest run | 130 passed, 0 failed, 8 skipped |
| Home setup browser test | 1 passed |
| Production frontend build | Passed |
| Backend JavaScript syntax | 184 files checked, 0 failures |
| Git whitespace check | Passed |
| Frontend lint | FAILED, 100 errors and 9 warnings at time of run |

The first functional run failed six navigation cases because Vitest used the
classic JSX transform. The test configuration was corrected and the cases
passed on rerun. The functional run excluded session and membership suites
and does not establish security coverage. The final run includes the three adapter configuration cases.

## Not executed

- Eight functional cases were skipped for lack of `AUCTION_TEST_MONGO_URI`.
  These include bid, trade, retention, fencing and Socket.IO integration cases.
- The live API integration case was skipped because
  `INTEGRATION_API_URL` was unset.
- Docker could not connect to its local engine. No local MongoDB executable
  was found. Real multi-process restart and settlement testing did not run.
- The browser test covers home setup only. Full multiplayer and responsive
  workflow testing remains outstanding.
- Cybersecurity audit and security-focused tests were not performed.

The MongoDB Socket.IO test uses two servers in one process and real sockets
when enabled. It is not a process-crash test. Mocked fencing tests do not
prove transaction behavior.

## Running database tests

Set `AUCTION_TEST_MONGO_URI` to an isolated replica set or sharded test
cluster, then run the functional suites. The integration fixtures create
uniquely named databases and drop them after the run. Never point these
fixtures at a production deployment.
