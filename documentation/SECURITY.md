# Private demonstration and launch controls

This build is a private test system. Use fictional passengers, drivers, vehicles, document references and financial records. It has no real card form, card vault, live payment endpoint or public transport reservation facility.

## Implemented controls

- Salted scrypt password hashes, randomly generated expiring session tokens and hashed recovery tokens. Password resets invalidate sessions. Staff created with the provisioning command use TOTP with a one-use time step.
- Parameterised SQL, server-side permission checks and ownership checks for rides, receipts, private pins, document decisions and finance actions. The API enforces transition order and quote ownership.
- Local binding by default. Binding to a LAN interface requires an explicit demo access key. The browser restricts script origins, rejects cross-origin JSON writes and sends no referrer on shared links.
- Immutable accepted quote snapshots, atomic assignment and charge transactions, balanced reversing entries and audit events. A single private demo intentionally serialises operational writes.
- Seeded GPS is visibly simulated. Registered device drivers opt into foreground positioning while online. The API rejects offline, stale, out-of-order and poor-accuracy updates. Passenger location requests are single-shot.
- Journey sharing uses random hashed tokens with limited scope, a six-hour expiry and active-journey checks. Creating a new link replaces the previous token. A passenger and assigned driver can message while their booking is active.
- Customer account deletion disables sign-in, clears credentials and saved addresses, and pseudonymises the profile. Historical booking, finance, support and map data have separate operational retention needs.

## Operator decisions before a pilot

Configure encryption for the host disk, database, backups and private TLS endpoint. Embedded development storage is a local filesystem directory. Staff authenticator secrets and audit records require operator-controlled storage protection. Seeded role switching, recovery through the local console and shared test accounts are development facilities.

Set retention periods for location points, private pins, support messages, identification documents, financial records and backups. Establish deletion procedures for each store and verify them. Local test data can be discarded or archived through the documented reset. A reset keeps a backup until the operator removes it.

Verify Tameside operator arrangements, driver and vehicle licensing, insurance, data protection, contact processes, accessible service, consumer terms and the marketplace payment model. The document workflow records **fictional references and reviewer decisions**. It cannot authenticate a real driving licence. No real identity files or bank account numbers belong in this release.

Use the local authority's licensing process before opening service to passengers. Selecting a borough in the dashboard only changes demonstration dispatch behaviour.

- [Tameside Council taxi licensing](https://www.tameside.gov.uk/w/taxi-licensing)
- [GOV.UK private hire operator licences](https://www.gov.uk/operator-licence-private-hire-vehicle)
- [UK police emergency contact guidance](https://www.gov.uk/contact-police)
