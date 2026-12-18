# Deployment requirements

## Observed configuration

The repository starts a persistent Node.js process with `npm start`. Express
serves the built `client/dist` directory. The repository did not establish
the actual hosting platform or its instance count. Hosting capabilities
remain UNVERIFIED.

| Setting | Purpose |
|---|---|
| `MONGO_URI` | MongoDB connection for application state |
| `PORT` | HTTP listener port, defaults to 5000 |
| `CLIENT_ORIGIN` | Browser origin list used by the application |
| `SOCKET_IO_ADAPTER` | `memory` by default, `mongo` for shared broadcasts |
| `VITE_API_URL` | Optional build-time API base URL, defaults to /api |
| `VITE_SOCKET_URL` | Optional build-time Socket.IO origin |
| `AUCTION_TEST_MONGO_URI` | Isolated test cluster only |
| `INTEGRATION_API_URL` | Optional live API test target |

No environment values are recorded here.

## Infrastructure

MongoDB transactions require a replica set or sharded cluster. The Socket.IO
MongoDB adapter also requires change streams. In shared mode, instances must
use the same database and the `socket_io_adapter_events` collection. A TTL
index expires adapter events. The application checks topology at startup.

Socket.IO 4.8 and the installed MongoDB adapter 0.4 use compatible
socket.io-adapter 2.5 versions. The adapter distributes broadcasts and does
not coordinate in-memory auction state. See the
[Socket.IO MongoDB adapter documentation](https://socket.io/docs/v4/mongo-adapter/).

Persistent Node.js processes and support for Socket.IO connections are
required. HTTP polling across load-balanced instances requires session
affinity. WebSocket-only transport does not use polling affinity. The
repository does not establish whether the hosting platform provides either.

## Deployment sequence

1. Build with `npm ci` and `npm run build`.
2. Run the functional and isolated database integration tests.
3. Verify transaction and change-stream support on the target deployment.
4. Start a single instance with `npm start`. The default adapter is local.
5. Enable `SOCKET_IO_ADAPTER=mongo` consistently on every instance only
   after testing the shared deployment. Verify cross-instance event delivery
   and recovery before routing production auctions to multiple instances.

The `/health` endpoint reports process HTTP health. The `/ready` endpoint
pings MongoDB with a bounded wait. Neither verifies transaction health,
event delivery or recovery. Recovery sweeps run periodically. The server
handles SIGTERM and SIGINT by stopping local jobs, draining tracked work,
closing connections and disconnecting MongoDB. The shutdown deadline is
35 seconds. Live shutdown and restart behavior remains unverified.
