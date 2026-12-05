# Hosting JUST RIDE

## Vercel customer demonstration

Import [bjstudiosgit/JustRide](https://github.com/bjstudiosgit/JustRide) from the Vercel dashboard. Keep the repository root as the project root and deploy `main`. The framework preset is **Other**. Leave build and output overrides disabled. The checked-in settings select Node 24.x and `npm run build:vercel`. This produces the static site, all regional map tiles, and one Node function serving `/api/*`.

| Setting | Value |
|---|---|
| `DATABASE_URL` | Pooled PostgreSQL connection string for an empty, dedicated database. A Neon database connected through Vercel Storage is one option. Keep the provider's TLS parameters. |
| `DEMO_ACCESS_KEY` | A private, randomly generated value with at least 20 characters. Share it with the customer separately from the site URL. |
| `APP_MODE` | Optional. Defaults to `demo`. |
| `JUSTRIDE_DISPATCH_CRON`, `CRON_SECRET` | Optional scheduled dispatch, described below. |

Set both required variables for the **Production** environment. For branch previews, configure a separate preview database and key. All variables above are server-side. Generate an access key locally with `node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"`. Redeploy after adding or changing variables.

On the first API request, JUST RIDE applies migrations and seeds the fictional fleet under database locks. The database user needs schema creation and data modification privileges. New deployments sharing that database keep existing bookings and finance records. The local embedded database remains available for running the Windows download.

### Check the customer link

1. Open `https://YOUR-DEPLOYMENT.vercel.app/api/health`. A working response identifies Greater Manchester and Tameside. A 503 at first start gives a configuration or database message. Check the environment scope, connection string, TLS settings and migration privileges, then redeploy if you changed a setting.
2. Open the homepage in a private browser window and enter the access key. **Demo workspaces** opens the passenger, driver and operations roles in separate tabs. The signed access cookie lasts eight hours. Each tab has its own role session.
3. Request the Ashton-under-Lyne to Stalybridge journey, accept in the driver tab and check the passenger sees the assignment. Share the working production URL and the access key. If Vercel displays its own sign-in screen, review the project's Deployment Protection setting or issue a Vercel shareable link for the customer.

### Dispatch while the site is idle

Open workspaces check for changes about every three seconds. Function instances use a common PostgreSQL revision and claim each dispatch tick under a database lock. While everyone is away, bookings stay in the database and the next active session processes due work. For a scheduled demonstration, keep one workspace open.

For unattended dispatch, a Vercel plan supporting **one-minute cron** can enable the included schedule. Set `JUSTRIDE_DISPATCH_CRON=1` and a separate random `CRON_SECRET` in Production, then redeploy. Vercel calls `/api/dispatch-tick` using its bearer secret. The default build creates no cron job. An external scheduler can call the same endpoint using that secret. Each call advances due work once.

### Reproduce the hosted checks

Run `npm ci`, `npm run check` and `npm test`. To check the packaged function against PostgreSQL, set `JUSTRIDE_TEST_DATABASE_URL` to a disposable, **empty** database, then run `npm run test:hosted`. The test checks simultaneous first requests, access control, private pins, competing driver acceptances, payment and a receipt after an instance restart. It leaves its fixtures in the test database. Add `-- --browser` to include the four-tab browser walkthrough with Python Playwright and Chromium installed.

## Updating an existing demo

Pull the new release into the existing installation and keep the same database connection or embedded data directory. On startup the brand migration changes the original demonstration name and colours, and keeps existing bookings, accounts, receipts and operator customisations. The hosted access key stays the same. For an existing Vercel project, check the linked Git repository points to `bjstudiosgit/JustRide` and redeploy `main`.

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

Use distinct directories, credentials and databases for development and testing. The included reset command manages only an embedded database. PostgreSQL administration and backup tools manage an external database. Managed provider settings, backups and optional PostGIS still need verification on the chosen host.

## Mobile release work

The Expo mobile source exports Android and iOS JavaScript bundles. Store distribution also needs native builds, signing identities, provisioning, real-device GPS and accessibility tests, and store configuration. Configure HTTPS access to the private API. Foreground local alerts are available. Remote push requires device credentials, token registration, delivery workers and operational testing.

## Scaling

For a live fleet, benchmark dispatch and database load, then size the scheduler and telemetry ingestion accordingly. The demonstration serialises booking commands with a database row lock. Choose a managed routing and geocoding service, provision backups and monitoring, then rehearse failover. No multi-city concurrency or capacity guarantee is claimed for this release.
