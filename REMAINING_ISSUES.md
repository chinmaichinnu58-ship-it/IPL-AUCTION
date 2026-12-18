# Remaining issues

| Severity | Issue and cause | Required action | Blocks production |
|---|---|---|---|
| Critical | Real MongoDB fencing, rollback and interruption behavior is unverified because no isolated replica set was available. | Run transaction and crash-recovery integration tests. | Yes |
| Critical | Multi-instance broadcast and full auction synchronization have not been exercised against real MongoDB. | Run the adapter tests and a multi-process auction lifecycle. | Yes |
| Critical | Socket security was not audited or tested in this work. | Obtain a separate security assessment before release. | Yes |
| High | Host controls, presence and recovery retain process-local state. A broadcast adapter alone does not reconcile it. | Verify each transition under concurrent instances and restart. | Yes for multi-instance deployment |
| High | Full trade, RTM, retention and Playing XI end-to-end workflows remain unverified. | Exercise each workflow against an isolated deployment. | Yes |
| High | Frontend lint reports 100 errors and 9 warnings. | Triage and fix the reported issues, including effect and unused-variable findings. | Release quality gate |
| Medium | Mobile, tablet and desktop workflows have limited browser coverage. | Test representative viewport sizes and interactive workflows. | Unverified |
| Medium | Health reports HTTP availability only and the entry point lacks explicit graceful shutdown handling. | Add and verify readiness and shutdown behavior for the chosen host. | Depends on hosting |
| Medium | Snapshot polling adds database load and roughly one second of latency. | Measure with representative room counts and load. | Load dependent |

The list records observed gaps and verification limits. It is not an
exhaustive inventory of undiscovered defects.
