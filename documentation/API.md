# Local API

Use the same origin as the web app. JSON writes require Content-Type application/json. Authenticated requests use Authorization: Bearer TOKEN. On a LAN-bound installation, also send X-Demo-Key for authentication endpoints. In a browser the demo stores session tokens per tab. Money is integer pence, distance is metres, duration is seconds and coordinates are latitude followed by longitude.

| Method and path | Request or response |
|---|---|
| GET /api/health | Demo mode, region, launch borough |
| GET /api/catalog | Brand, ten operating boroughs, pickup flags, categories and featured stops |
| GET /api/places?q=ashton&area=tameside | Up to 25 matching places or representative streets |
| GET /api/places?lat=…&lon=… | Nearest catalogued entry within 2 km |
| GET /api/places?ids=ashton,stalybridge | Resolve IDs. Private pinned stops require the owning passenger or an operations role |
| POST /api/auth/demo | A seeded persona ID such as rider, driver-a or control |
| POST /api/auth/register | name, login, password and role customer or driver |
| POST /api/auth/login | login and password. Staff also supply otp |
| POST /api/auth/recover | login. Development recovery delivery goes to the local console |
| POST /api/auth/reset | code and new password |
| POST /api/auth/logout | Removes the current session |
| GET /api/state | Current user's bookings and role-specific data |
| GET /api/events | Authenticated server-sent event stream. ready and change prompt a state refresh |
| GET /api/bookings/ID | Authorised journey details, timeline, recorded positions, messages and receipt measurements |
| GET /api/bookings/ID/receipt | Downloadable text receipt after successful payment |
| GET /api/export?type=ledger | Finance ledger or driver's own earnings CSV |
| GET /api/export?type=bookings | Operations or finance booking CSV |
| GET /api/share?key=… | Limited active-journey view using an expiring shared token |

## Commands

Commands are JSON POST requests to /api/actions/NAME. Successful commands return an object. Errors use an HTTP status and a JSON error string. A conflict uses 409, an unauthorised action uses 403, invalid input generally uses 422, and an inaccessible journey detail returns 404.

| Name | Principal inputs and behaviour |
|---|---|
| pin-place | name, lat, lon. Saves a private road entrance inside Greater Manchester |
| quote | origin, destination, category, optional promo, usePin and scheduled ISO timestamp. Returns quote ID, expiry, geometry, time, fare and rules |
| book | quote and matching optional scheduled timestamp. Repeating the same quote returns the existing booking |
| availability | online boolean. Checks approval and documents |
| accept / decline | offer ID. Server atomically resolves competing acceptances |
| advance | booking, next step and pickup pin when required |
| autoprogress | booking, enabled. Controls the assigned seeded driver's simulated progression |
| gps | lat, lon, accuracy, at and optional speed and heading. Online device drivers only |
| message / share | booking and message body, or booking alone to issue a sharing token |
| cancel | booking and optional noShow. Driver release requeues an eligible trip |
| pay | booking, attempt, outcome success or fail, optional integer tip |
| rate | booking, stars from 1 to 5, optional review |
| refund-request / refund | booking and reason. Only authorised finance roles approve refunds |
| payout | driver. Records the reconciled available demonstration balance |
| ticket / resolve-ticket | body and optional booking, or ticket id |
| save-place / unsave-place | place and label, or saved-address id |
| preferences / account-delete | notification and theme settings, or confirm true |
| driver-application | vehicle fields, category IDs, seats, area, authority, document references and expiry dates |
| verify / driver-status | driver, kind and verified flag, or driver and approval decision |
| area | area ID and enabled flag to open or close pickups |
| price | area, category, base, minimum, per_mile, per_minute, fee, commission in basis points |
| price-extras | area, category, distance unit, per_km, peak, night and airport supplements |
| driver-commission | driver and basis-point rate, or null to use the borough rule |
| dispatch | strategy broadcast or sequential, radius, expansion, countdown and timeout |
| allocate | booking and driver, with full eligibility checks before committing |

A dispatcher can create a quote or booking for an existing passenger by supplying customer. Private pin, price and permission decisions are always checked by the API. The integration tests contain executable request examples.
