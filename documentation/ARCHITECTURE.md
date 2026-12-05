# Architecture

The passenger site, driver workspace and operations dashboard share one Node.js TypeScript API and relational database. Each request identifies its actor from a hashed, expiring session token. The server validates permissions, vehicle eligibility and state transitions. A client cannot set the fare, choose its earnings or assign itself a booking.

| Component | Source | Responsibility |
|---|---|---|
| Passenger web, public pages | apps/web/src/main.tsx, Rides.tsx, forms.tsx | Stop search, private map pins, quotes, booking, history, account and receipt |
| Driver and operations web | apps/web/src/Operations.tsx, Insights.tsx | Offers, journey controls, compliance decisions, pricing, dispatch, ledger and analytics |
| Native passenger and driver | apps/mobile | Two Expo applications using the same API and map data |
| API and sessions | services/http.ts, vercel.ts, server.ts, db.ts, mfa.ts | HTTP, validation, persistence, session management, TOTP and live events |
| Dispatch and pricing | services/engine.ts, packages/domain.ts | Route-backed quotes, dated snapshots, eligibility, offer expiry, atomic assignment and scheduling |
| Authorised commands | services/actions.ts | Account, driver, booking, refund, payout, messaging and configuration changes |
| Queries and reporting | services/state.ts, analytics.ts | Role-specific state, trip details, receipts, demand and financial reporting |
| Routing | services/routing.ts | Regional road graph, private entrance pins, turn restrictions and optional OSRM |
| Database and demo fleet | database/migrations, services/seed.ts | Tables, constraints, indexes, persisted configuration and fictional seed accounts |

## Booking and payment integrity

The initial release serialises operational writes using a database row lock inside a transaction. Quote reuse returns the same booking. Partial unique indexes prohibit a second active assignment for a driver and prevent multiple active on-demand journeys for one passenger. A driver needs an unexpired open offer and current approval at acceptance. The same transaction assigns the booking, records the event and withdraws competing offers. Reallocation closes the previous assignment before creating another.

Customer cancellation ends the search. Before collection, an assigned driver can release a job back to dispatch. With sequential allocation, the engine selects the eligible driver with the shortest estimated pickup time. With broadcast, it offers to all eligible drivers inside the active radius. Declines do not change a driver's price, rating or approval.

A charge creates a payment record and three balanced ledger entries in one transaction. A unique booking-and-attempt key makes retries safe. A second successful charge is prohibited by a database constraint. Tips increase the driver payable balance. A full simulated refund adds reversing entries. Payouts are separate entries in the payouts table, and available balance is the driver's net ledger entitlement less completed payouts. A refund after payout can produce a negative balance for reconciliation.

The journey state progresses from accepted, approaching, arrived, waiting, collected, riding and destination to payment due. Payment attempts, receipts and earnings entries are discrete audit events. Scheduling, cancellation, timeout, no driver and refunds have explicit outcomes. The interface renders status labels from the shared package.

## Live updates and storage

Local browser clients subscribe to an authenticated event stream. Hosted browsers poll an authenticated revision endpoint and refresh when a committed change advances the shared revision. An event signals a change. Each client reloads only the state its role may access. A reconnect begins with a fresh snapshot. No private coordinates, addresses or payment information appear on the event stream itself. Native clients retrieve fresh snapshots every 2.5 seconds in the foreground.

PGlite runs embedded PostgreSQL in a persistent directory for a single API process. DATABASE_URL switches to an external PostgreSQL pool using the same SQL. The optional PostGIS migration adds generated driver points and borough geometries with spatial indexes. The demo uses an in-memory road-node grid for routing and point-in-polygon tests for pins. Hosted functions use PostgreSQL for revision tracking, dispatch ownership and private pin synchronisation. Each instance loads the same bundled road graph. A short transaction claims each due dispatch tick. Local installations run a timer in the Node process.

The graph contains 573,591 road vertices, 115,134 road ways and 2,150 imported node-based turn restrictions. Offers use road time for proximity ranking. Driver locations are coarsened on the passenger's available-fleet map. A confirmed passenger sees their own assigned driver's location. The demand view groups one week of requests into cells and suppresses cells with fewer than three bookings.
