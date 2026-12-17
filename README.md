# IPL Auction Simulator V2

React/Vite client and Express/Mongoose/Socket.IO server for an IPL auction workspace. Application code lives in `client/`, `server/`, and `shared/`; imported source data and assets are retained in `server/data/` and `client/public/`.

## Run locally

Requirements: Node.js 20.19+ or 22.12+, npm, and access to the configured MongoDB database.

```powershell
npm install
npm run dev
```

Open <http://localhost:5173>. `npm run dev` starts the API/socket server on port 5000 and Vite on port 5173. To start either separately, use `npm run dev:server` or `npm run dev:client`.

The local `.env` was copied from the Simulator reference project and is private. Keep it out of source control and logs. `.env.example` contains placeholders only. Only `VITE_` variables are exposed to the browser; never put database credentials in them.

## Application areas

- Home with separate official and custom retention entry points and animated cricket equipment artwork.
- Room lobby with invite URLs, team claims, participant sessions, and Socket.IO presence.
- Official retention records and backend-validated custom retention limits (up to six: four capped and two uncapped; overseas uncapped retention is configurable and disabled by default).
- Player reconciliation and auction room flows, including backend bid/timer rules and RTM state handling.
- Team HQ with squad and playing XI/Impact Player validation, plus trade requests and history.
- Mongo-backed room state, session authentication, and server-side validation for protected operations.
- Franchise exit workflow with frozen-team safeguards, retryable AI analysis, verified XI/Impact recommendations, and room-wide squad ratings.

## Franchise exit analysis

AI analysis is disabled unless the server has both `FRANCHISE_AI_ENABLED=true` and `FRANCHISE_AI_BILLING_MODE=free`. Configure `GEMINI_API_KEY` for the primary provider and `GROQ_API_KEY` for fallback; optional `GEMINI_MODEL` and `GROQ_MODEL` override the defaults. Keys stay on the server and are never sent to the browser. The billing-mode flag is an operator assertion; provider calls were not made as part of implementation. Requests use a timeout and bounded retries. Missing player country or wicketkeeper classifications block analysis until a host records a source note and verified values. Do not set the enablement flags unless the selected provider account and model are confirmed to fit the intended free-tier use.

The exit dashboard is available in Team HQ. Managers can request exit at 18–24 players; the system freezes a team at 25 and starts automatic analysis. A host may complete teams below 18 after confirming the exit. Host completion requires at least 11 players so a valid starting XI can be formed. Exit attempts and host actions are persisted for room audit. AI recommendations are validated against the server's squad snapshot; final category scores and weighted rating are calculated by the server. A manager's custom XI is analyzed only after an explicit request and can be locked; the host may reopen it. Impact Player reassessment does not change a locked XI.

## AI auction managers

The host can fill unoccupied franchises with the lobby's **Fill AI Bots** control. The backend assigns only vacant slots in one atomic room update, preserves human managers, and locks assignments when the auction starts. Each franchise has a distinct deterministic strategy profile. Bots assess their current squad, retained spend, purse, open slots and role gaps, then make delayed decisions for the current player using verified player attributes already loaded for that round. Ordinary bidding does not call Gemini or Groq. Every bot bid is routed through the same backend bid validation and conditional database acceptance used for human bids; the engine checks purse, roster size, overseas limit, bid increment and frozen status.

When the host opens the retention centre, automatic selection runs only for the existing `CUSTOM_2024` workflow. It uses that franchise's supplied eligible squad and the existing custom-retention validator and price rules. Official 2025 retention and the supplied 2026 mini-auction retained roster remain authoritative and are left unchanged. If a bot's retention validation fails, it remains unconfirmed and the host receives an error to review.

During the final three seconds of live bidding, a human franchise manager can use **+4 sec** once per franchise per player. The server atomically extends the persisted deadline by four seconds and broadcasts the accepted deadline to the room. The normal timer expiry and sale flow then continues. AI managers and hosts cannot use this control.

Host-only endpoints: `POST /api/lobby/:roomId/fill-ai-bots` and `POST /api/auction/retention/auto-bots`. Socket events include `aiBotAssignmentsUpdated`, `botRetentionCompleted`, `aiBotBidUpdate`, and `thinkTimeExtended`; timer synchronization continues through `timerTick`. Persistent bot strategy/decision state is stored in `AIBotManager`; `AuctionRoom` stores assignment and lock state, while `AuctionState` stores timer status and per-player extension usage. These are schema additions only; no database migration or live database write was run.

The API does not seed or overwrite existing collections on startup. Do not use destructive database commands against the configured database.

## Data provenance

The richer `IPL-AUCTION-SIMULATOR` project supplied the active client/server baseline, logos, available player images, team data, player records, auction lists, stats, and retention material. `IPL-AUCTION-ANTIGRAVITY` was recursively inspected and compared; its overlapping implementation was older and did not replace the more complete baseline. Both reference projects remain unchanged.

The supplied 574-player dataset is `server/data/career-stats/ipl_2025_auction_sets_574.json`; the source CSV, season squads, official retention records, player statistics, team logos, and related assets are also included. The read-only data endpoint returned 574 official auction players, 46 official retentions, 27 previous-squad players missing from the auction pool, and one ambiguous name match. Ambiguous reconciliation matches are reported instead of silently duplicating a player.

## Build and verification

```powershell
npm run build
npm test
npm run test:integration
npm run test:e2e
```

`npm test` runs the deterministic core rules suite. `npm run test:integration` performs a read-only `GET /health` check when `INTEGRATION_API_URL` points to a running API; without that variable the integration check is skipped. `npm run test:e2e` runs the Playwright Chromium home setup smoke test and starts a temporary Vite server. These checks do not create or change persistent database records.

The currently exercised test coverage includes retention limits, RTM allocation and timer gating, player reconciliation, bid increments, lineup/Impact Player validation, official/custom home navigation, and read-only live player/room endpoints. The full multiplayer auction lifecycle (including live bid/RTM decisions, trade settlement, reconnect under concurrent clients, and persisted lineup edits) has not been exercised end to end yet.

## Known development caveats

- `npm audit --omit=dev` reported no production dependency vulnerabilities in the completed audit. The full development dependency audit reported seven findings in test/lint tooling; automatic fixes require breaking major-version upgrades and were not applied.
- Vite reports the optional 3D auction-room chunk as large; the regular route bundles are split and lazy loaded.
- No mutating integration tests were run against the supplied database, to preserve its existing records.
