# Backend deployment guide

## Runtime

Use Node.js 22.12 or later, install with `npm ci`, build with
`npm run build`, and start with `npm start`. Express serves the built
client from `client/dist`.

Configure `MONGO_URI`, `PORT` and `CLIENT_ORIGIN` for the deployment.
`SOCKET_IO_ADAPTER` defaults to `memory`. Set it to `mongo` on every
instance only after validating shared MongoDB operation. Optional request
completion logs are enabled with `REQUEST_LOGS=true`.

The optional franchise analysis integration uses the existing Gemini and
Groq configuration. Core auction settlement does not require an AI response.
Keep test database configuration separate from the application database.

## Infrastructure

Transactions require a MongoDB replica set or sharded cluster. The shared
Socket.IO adapter additionally uses change streams and a TTL index on
`socket_io_adapter_events`. Every instance must use the same database.
Persistent Node.js processes and Socket.IO transport support are required.
HTTP polling behind a load balancer requires session affinity.

## Operations

`/health` reports HTTP liveness. `/ready` performs a bounded MongoDB ping
and returns 503 during shutdown or when the ping fails. Readiness does not
prove transaction or event-stream health.

SIGTERM and SIGINT stop local schedules, drain tracked work, close sockets
and disconnect MongoDB. Shutdown has a 35-second deadline. Recovery sweeps
resume eligible persisted auctions at startup and periodically.

Verify actual backup schedules, restore procedures, instance routing and
shutdown grace periods with the hosting provider. No hosting configuration
or production database was changed. See the
[Socket.IO adapter documentation](https://socket.io/docs/v4/mongo-adapter/)
for adapter operating requirements.
