# JUST RIDE

**Better fares. Fairer earnings.**

Private Hire · Airport Transfers · Executive

JUST RIDE is a working ride-hailing demo for Greater Manchester, starting in Tameside. A passenger sees the price before booking. A driver sees both stops and exactly what the job pays before deciding whether to accept.

## Host the customer demo on Vercel

1. [Import JUST RIDE into Vercel](https://vercel.com/new/import?s=https%3A%2F%2Fgithub.com%2Fbjstudiosgit%2FJustRide). Choose the `main` branch and the repository root. The repository supplies the build command and runtime.
2. Connect a dedicated, empty PostgreSQL database. Set its pooled connection string as `DATABASE_URL`. Set `DEMO_ACCESS_KEY` to a new private value of at least 20 characters.
3. Click **Deploy**. If you added the database or key after the first build, **Redeploy**. Open `/api/health` on the resulting site, then share the homepage and the access key with the customer.

The passenger, driver and operations screens use the same hosted database. Open **Demo workspaces** to show the same ride from each side. The customer can use the browser on a phone or laptop. [Hosting details and troubleshooting](documentation/DEPLOYMENT.md)

## Customer walkthrough

### 1. The passenger gets an upfront fare

This trip from Ashton-under-Lyne Interchange to Stalybridge Station was quoted at **£6.50**. The passenger can review the route, pickup estimate and fare before requesting a driver.

![Passenger booking screen showing the local road route and the £6.50 upfront fare](documentation/screenshots/passenger-quote.webp)

### 2. The driver sees the full offer

With the demo commission set to 10%, the driver sees **£5.85 in earnings** and **£0.65 in platform commission**. When one driver accepts, the offer disappears from the other drivers’ screens.

![Driver offer showing the pickup, destination, passenger fare, commission and driver earnings](documentation/screenshots/driver-offer.webp)

### 3. Operations follows the same booking

The dispatcher can follow the booking from request to completion. A successful demo payment creates a passenger receipt and records the fare split in the financial ledger.

![Operations finance dashboard showing the completed fare and driver earnings](documentation/screenshots/operations.webp)

The demo accepts pickups across Tameside's nine towns and destinations in all ten Greater Manchester boroughs. It uses fictional drivers, simulated vehicle movements and demonstration payments.

**Try it on Windows:** [Download the packaged demo](https://github.com/bjstudiosgit/JustRide/releases/download/v0.2.0/JustRide-Greater-Manchester.zip) and follow the steps below.

## Start on Windows

Install Node.js **24.12 or newer** and extract the packaged demo to a writable folder. Double-click **Start-JustRide.cmd**. The launcher installs missing packages and starts the shared service. Open **http://127.0.0.1:4180**. Keep the terminal open while using the app.

## Start from a terminal

Run these commands in the folder containing package.json.

```sh
npm ci
npm run dev
```

This builds the web apps and starts the API, database, dispatch worker, payment simulator and maps. The first start creates the database and fictional fleet. Subsequent starts can use `npm start`. The packaged demo includes a compiled web build. A source checkout builds it with the command above. The bundled regional map data works locally. The initial package installation requires internet access. A rebuild is necessary after changing the web source.

## Try a complete journey in four tabs

| Tab | Local path | Starting account |
|---|---|---|
| Passenger | `/?as=rider` | Robin Vale |
| First driver | `/driver?as=driver-a` | Morgan Reed |
| Second driver | `/driver?as=driver-b` | Avery Lane |
| Operations | `/operations?as=control` | Demo administrator |

The **Demo workspaces** button opens each role in a separate tab. Sessions are held separately per tab. The third seeded driver, Kit Rowan, has the accessible eight-seat vehicle.

1. Open all four tabs. Request the default standard ride as the passenger. Open the fare breakdown to inspect the quote.
2. Compare the driver offers. Each includes both stops, the fare, commission and earnings. Accept in one driver tab. The other offer disappears.
3. Use the assigned driver's journey buttons from pickup to completion. **Automatically progress this demo journey** moves through the stages with simulated positions. If the passenger requested a PIN, the driver must enter it before collection.
4. Follow the journey from the passenger tab. Try messaging the driver or sharing the expiring journey link. After completion, select a failed demonstration payment, then retry successfully. Download the receipt.
5. Open **Finance** to reconcile clearing, commission and driver earnings. Request a refund as the passenger and approve it in operations. Refund entries reverse the original ledger entries.
6. Restart the server and reopen the tabs. Accounts, journeys, receipts and financial records persist.

The default commission is 10%. A £10 fare produces £9 driver earnings and £1 platform commission. The dashboard supports rates up to 15%. Prices are illustrative. No driver or payment account is connected to a live service.

## Greater Manchester coverage

The demo enables pickup across Ashton-under-Lyne, Audenshaw, Denton, Droylsden, Dukinfield, Hyde, Mossley, Stalybridge and Longdendale. Manchester Piccadilly and Manchester Airport, The Station are included as destinations. The airport route is to the station road access.

Use the stop selector to search **36,225 named places and street entries**, or drop a private pin at a road entrance. Search results are based on the bundled map extract. A named street uses a representative road point. Use a pin for a particular door or entrance. The server checks the pickup borough and road access. The full region works without a commercial map key.

**Operations → Areas** controls pickup availability for each borough. A newly enabled borough needs approved, online drivers assigned to that area to fulfil requests. Demo approval and geographical switches do not establish real-world operating permission.

## Configuration and accounts

Copy `.env.example` to `.env` to change the port, host, brand name for a fresh database, data directory or routing provider. Seeded pricing, commission, vehicle and dispatch settings are persisted. Update pricing through Operations. Monetary fields in the API and CSV exports use integer pence. Commission fields use basis points.

A test passenger or driver can register from **Account → Register or sign in**. Use fictional details. Registered drivers start pending. They submit vehicle and document references in **Driver hub → Documents**. An authorised reviewer can verify each document and approve or suspend the driver. Approved device drivers need a valid foreground location before dispatch. Browsers require a secure context for geolocation. The three seeded drivers use simulated GPS.

For a dedicated password-protected staff account, stop the embedded server before running the command below. Choose admin, operations, dispatcher, finance, compliance or support. Save the generated password and authenticator setup key privately, then restart the server. Use the staff authenticator field when signing in. Shared demo personas deliberately allow local role switching.

```sh
npm run staff -- finance finance@example.invalid "Test Finance"
```

Recovery codes for registered fictional email or phone identifiers are delivered to the local server console for development. Email delivery, SMS delivery and phone-number ownership verification require external integration.

## Reset

Stop the server, then run the following commands. The reset preserves the previous embedded database in a timestamped backup folder. It refuses to operate on an external PostgreSQL connection.

```sh
npm run reset -- --confirm
npm start
```

## Native passenger and driver apps

The Expo source in `apps/mobile` builds two separately identified applications for Android and iOS. Start the API and web map first. Open two further terminals in the mobile folder.

```sh
cd apps/mobile
npm ci
npm run passenger
```

```sh
cd apps/mobile
npm run driver
```

The packaged demo ZIP also includes the verified Metro exports in bundle-customer and bundle-driver. These contain Android and iOS JavaScript bytecode for their respective native app builds.

Ports are 8081 for the passenger app and 8082 for the driver app. Use an Expo SDK 54-compatible client or development build. The native apps use secure device session storage, native controls, foreground GPS and local notifications. An embedded web map uses the same local tiles. Native screens refresh from the server every 2.5 seconds while in the foreground. The driver web workspace provides the document application and the full operations dashboard runs in a browser.

For a phone on a private LAN, set HOST to your LAN IP or 0.0.0.0 and configure a fresh DEMO_ACCESS_KEY of at least 20 characters on the server. Enter the server address and key in the mobile connection screen. Use a trusted private HTTPS endpoint for native builds that restrict cleartext HTTP. Android emulator host access usually uses 10.0.2.2. On an iOS simulator, use 127.0.0.1. Restrict inbound access to the development devices.

## Verify the build

```sh
npm run check
npm test
npm run build
```

Optional browser test after building the web app:

```sh
python -m pip install playwright
python -m playwright install chromium
python scripts/test-browser.py
```

Set CHROMIUM_EXECUTABLE to use an already installed Chromium browser. Tests create and remove their own demo databases. To check the mobile source and export both Android and iOS JavaScript bundles, run the following inside apps/mobile.

```sh
npm run check
npm run export:passenger
npm run export:driver
```

## Project documentation

- [Architecture and component layout](documentation/ARCHITECTURE.md)
- [API and event contract](documentation/API.md)
- [Private deployment and operations](documentation/DEPLOYMENT.md)
- [Security, privacy and licensing](documentation/SECURITY.md)
- [Regional geodata, attribution and rebuild](documentation/MAP-DATA.md)
- [Delivery status, test evidence and roadmap](documentation/STATUS.md)
