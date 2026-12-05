# Release status

## Delivered and exercised

This release prioritises the complete passenger-to-driver booking lifecycle. It includes the shared API and database, passenger booking site, driver workspace, operations dashboard, native mobile source, offline regional maps, migration scripts, demo accounts, tests and deployment instructions for Windows, Node servers and Vercel.

| Capability | Evidence |
|---|---|
| Tameside launch with Greater Manchester destinations | Route tests from all nine launch towns to Manchester Piccadilly and from Ashton to destinations across the other boroughs. Polygon checks, out-of-area rejection and borough activation are exercised. |
| Quotes and dispatch | Road geometry, integer fare splits, immutable quote snapshots, expiry, pickup availability, single-use quotes, sequential/broadcast offers, agreement overrides and manual reassignment are covered by automated tests. |
| Vercel build | The production build emits the web app, regional tiles and an API function. Two instances were tested against a separate PostgreSQL process, including concurrent initialisation and receipt retrieval after restart. |
| Assignment integrity | Two drivers submit competing acceptance requests. One succeeds, the other receives a conflict. The second offer also disappears in the independent driver browser session. |
| Passenger and driver workflow | Arrival, waiting, collection, pickup PIN, journey start, completion, recorded points, sharing and cancellation are tested through the API. The four-window browser check follows a complete manual journey. |
| Finance | Failure, retry, duplicate-payment rejection, tips, receipt download, balanced ledger, refund approval and full reversal are tested. There is a separate demonstration payout command. |
| Administration | Approval and expiry checks, document reminders, driver agreement rates, scheduling, area controls, pricing snapshots and role separation are exercised. The operations browser receives the trip and the ledger. |
| Persistence and audit | Restart tests verify that the account, trip, assigned driver, route events, payments and refund ledger survive. |
| Native deliverables | Passenger and driver source passes TypeScript checks and exports separate Android and iOS JavaScript bundles. Device installation, foreground GPS accuracy and native notification delivery need physical-device testing. |
| Browser usability | The four-session Chromium smoke test exercises passenger, two drivers and operations. It also checks receipt download, finance, analytics and horizontal overflow at a 390-pixel viewport. |

The automated Node run reports **18 passing tests including two parent test groups**. The default example observed on 5 December 2026 was **£6.50** from Ashton-under-Lyne Interchange to Stalybridge Station in Standard. The simulated ledger allocated **£0.65** to the platform and **£5.85** to the driver. This is an example from the seeded price rules and road extract.

## Working with demonstration providers

- The three seeded drivers, their documents and their availability are fictional. Automatic route movement is accelerated and labelled. Driver stage changes can be manual or simulated.
- Payment, refund and payout flows update real database records with simulated money. The driver can inspect the offered earnings before accepting. No card credentials or bank account details are collected.
- Registered drivers may use device foreground GPS after submitting fictional references and obtaining demo approval. Browser and native device permissions control location access.
- Web notifications use the authenticated event stream. Native local notifications are opt-in. Account recovery uses the server console. Provider-backed email, SMS, number verification and remote push remain outstanding.

## Partial features and external work

| Area | What remains |
|---|---|
| Pricing | Base, minimum, distance in miles or kilometres, time, booking fee, peak, night, airport, vouchers and commission are implemented. Waiting and cancellation charging, toll detection, mid-trip changes with passenger consent, future effective-dated rule scheduling and tax treatment need policy and implementation. |
| Payments | Live marketplace payments, stored payment-method tokens, Apple Pay, Google Pay, PayPal, signed webhooks, provider fees, chargebacks, bank settlements and tax reconciliation need provider integration. |
| Compliance and identity | Document references, expiry checks and approval controls are implemented. Verified identity, secure document/photo uploads, payout account onboarding and substantive licensing decisions require production services and operator procedures. |
| Mobile | Core booking, offers, earnings, journey controls and foreground location are present. The web app provides the fuller account, application, administration and support workflows. Signed native builds, on-device tests, background delivery and offline GPS buffering are pending. |
| Mapping | Offline regional routing and a configurable OSRM provider are present. Full postal address resolution, traffic forecasts, vehicle-specific access restrictions and supported turn-by-turn navigation are pending. Some named-road points represent an entire street. A private pin can specify an entrance. |
| Reporting | Booking, revenue, pickup, satisfaction, hourly demand, borough and repeat-rider views use stored data. Full retention cohorts, fleet utilisation, driver online and active earnings comparisons, and statutory financial reporting need further work. |
| Operations | Local and hosted operation, role controls and database-coordinated dispatch are present. Dedicated workers, capacity benchmarking, production retention enforcement, backup recovery rehearsal and a security assessment are pending. |
| Commercial expansion | Corporate invoicing, multi-stop and recurring rides, referral rewards, subscriptions, emissions estimates and demand forecasting remain future stages. |

## Release sequence

1. Validate fare assumptions, vehicle categories and dispatch settings with a Tameside operator and volunteer test drivers using fictional journeys.
2. Verify a private external PostgreSQL/PostGIS deployment, signed native builds, physical devices, transport encryption, backups, operational retention and accessibility.
3. Agree the operator, insurance and payment model. Implement secure identity, communications and payment providers in their test environments.
4. Perform fleet-scale load and concurrency testing, security review, failure recovery, location-quality testing and reconciliation against provider settlements.
5. After the operator verifies the real-world requirements, run a controlled Tameside pilot. Enable additional Greater Manchester pickup boroughs only when eligible fleet coverage and operating arrangements are in place.

Public passenger bookings have not been opened and no live transport, licensing or payment integrations have been activated.
