# Private deployment

## Single-machine demonstration

Use the root README. Keep the web bundle, public map folder, database assets and API in the same application root. Start one Node process. The complete frontend and backend run on one origin. No third-party tile, route, payment or messaging request is necessary for the default booking flow.

The web bundle in dist has been built for this source. Static regional assets are served from public. Hosting only the web bundle will not supply booking services. A static Cloudflare Pages upload alone cannot run this application.

## Private server with an external PostgreSQL database

1. Provision a dedicated empty database and a private application user. Configure its connection via DATABASE_URL in the service environment. Grant migration privileges during initial setup.
2. Enable TLS on the database connection according to the host's certificate policy. Keep secrets outside source control. For managed PostGIS set DB_POSTGIS=1 with the extension available and permitted on that database.
3. Install Node 24.12 or newer, run npm ci, npm run check, npm test and npm run build in a test checkout.
4. Run one API instance with APP_MODE=demo. For a non-loopback bind, configure a strong DEMO_ACCESS_KEY. Put the instance behind an authenticated private HTTPS endpoint or private network. Forward the EventSource stream without buffering. Preserve the public Host and Origin consistently.
5. Run the four-tab test in the README and take an encrypted backup. Restore it into a separate test instance and verify a booking timeline and financial ledger.
6. Use the application's own API and static routes for frontend, tiles and receipts. Optional OSRM_BASE_URL can point to a private driving router with Greater Manchester coverage.

Use distinct directories, credentials and databases for development and testing. The included reset command manages only an embedded database. PostgreSQL administration and backup tools manage an external database. The external PostgreSQL and optional PostGIS deployment path has not been exercised against a managed host in this delivery.

## Mobile release work

The Expo mobile source exports Android and iOS JavaScript bundles. Store distribution also needs native builds, signing identities, provisioning, real-device GPS and accessibility tests, and store configuration. Configure HTTPS access to the private API. Foreground local alerts are available. Remote push requires device credentials, token registration, delivery workers and operational testing.

## Scaling

Replace the single-process notifier with a durable publish/subscribe channel, separate the background scheduler and telemetry ingestion, and replace the demonstration-wide write lock with row-level reservation logic validated under load. Choose a managed routing and geocoding service, provision backups and monitoring, then rehearse failover. No multi-city concurrency or capacity guarantee is claimed for this release.
