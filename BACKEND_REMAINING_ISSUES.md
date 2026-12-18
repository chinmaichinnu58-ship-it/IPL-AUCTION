# Backend remaining issues

| Priority | Issue | Next verification |
|---|---|---|
| Critical | Transaction and fencing behavior remains unverified on a real replica set. | Run isolated MongoDB integration and interruption tests. |
| Critical | Cross-instance auction lifecycle and restart recovery remain unverified. | Exercise separate backend processes with real clients. |
| Critical | Security assessment was not performed. | Obtain a separate assessment before production release. |
| High | Some host controls and timers retain process-local state. | Verify transitions under concurrent instances. |
| High | Historical retention balances may reflect the previous accounting defect. | Reconcile using a copy of historical records before any correction. |
| Medium | Snapshot polling continues once per second per instance. | Measure database load with representative room counts. |
| Medium | Player listing and legacy sold-player requests remain unbounded. | Evaluate consumers before changing default pagination. |
| Medium | Some background operations outside the tracked job groups may still run at shutdown. | Exercise shutdown during active requests and scheduled work. |

This is an inventory of observed gaps and verification limits. It does not
establish that no other defects exist.
