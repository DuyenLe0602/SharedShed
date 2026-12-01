# SharedShed

SharedShed is a senior design prototype for sharing items through in-person
exchanges or Smart Lockers. The application includes listings, reservations,
messaging, notifications, reviews, condition reports, and administrator dispute
review. Rental rates and deposit amounts are recorded; this version does not
collect payments or process refunds.

## Current workflow

1. The lender publishes an item with photos, availability, pricing, and locker fit.
2. The borrower requests dates and a pickup method.
3. The lender approves or declines the request. Approval reserves the dates;
   Smart Locker assignment can be retried if access setup cannot finish.
4. Before handoff, the lender saves a condition report with photos.
   For in-person exchanges, the lender confirms **Lend Out**.
   For Smart Lockers, the lender uses the drop-off code and confirms deposit;
   the borrower then uses a separate pickup code and confirms collection.
5. Before return, the borrower saves a condition report and selects **Ready to
   Return**. Smart Locker returns receive a return assignment and code; the
   borrower confirms drop-off and the lender confirms retrieval. For in-person
   returns, the lender confirms receipt.
6. Participants can submit eligible disputes for administrator review and leave
   reviews after completed reservations.

Unlocking a locker does not complete a handoff in the app. Users must make the
corresponding confirmation. See the [locker lifecycle](docs/smart-locker-lifecycle.md)
and [condition logs and disputes](docs/condition-logs-and-disputes.md).

## Repository structure

- `frontend/` — Expo application, Firebase client services, and frontend tests
- `functions/` — Firebase Cloud Functions and backend build configuration
- `hardware/` — Raspberry Pi controller, device drivers, and evidence handling
- `docs/` — setup, feature guides, and historical technical reports
- `firestore.rules`, `storage.rules` — Firebase access rules
- `firebase.json` — deployment configuration

## Development setup

Use Node.js 22 (22.13 or later within that major version) and npm. The frontend
uses Expo SDK 58; the Functions runtime is Node 22. Install both sets of locked
dependencies from the repository root:

```sh
npm ci --prefix frontend
npm ci --prefix functions
```

To start the frontend:

```sh
cd frontend
npm start
```

Open the web URL or scan the QR code with an Expo Go installation compatible with
SDK 58. If Metro cannot reach the phone, `npx expo start --tunnel --clear` is an
alternative for the app bundle. It does not tunnel Firebase emulator traffic.

With no environment overrides, the app connects to `sharedshed-a21bd`.
For isolated local testing, use the [Firebase emulator guide](docs/local-firebase-emulators.md).
The emulator setup command writes ignored local environment settings, so check
those settings before switching back to the hosted project.

Firebase account access, deployed rules/functions, and Pi credentials are separate
from the repository. A checkout does not provision them. Current deployment state
must be checked in the project's Firebase environment.

## Backend and hardware

Build the Functions source from the repository root:

```sh
npm run build --prefix functions
```

Build before using generated Functions output. The existing Functions
`npm run deploy` script deploys only `manageListing`; it is not a complete
backend deployment command. See the short [deployment guide](docs/deployment.md).
Historical reports are indexed in [docs/README.md](docs/README.md).

See [Raspberry Pi setup](docs/hardware-setup.md) for hardware dependencies,
credentials, wiring configuration, and startup options.

## Verification

From `frontend/`:

```sh
npm test
npx tsc --noEmit
npm run lint
```

Emulator-based checks and their prerequisites are documented in the
[local test guide](docs/local-firebase-emulators.md). These commands do not establish
that physical hardware or the deployed Firebase environment works correctly.

## Historical and experimental branches

Use `main` for the delivered project. These branches are retained for future
development and are not necessarily compatible with current `main`:

- [`feature/geolocation`](https://github.com/DuyenLe0602/SharedShed/tree/feature/geolocation) — Device-location and distance features; integration with current `main` remains pending.
- [`integration/condition-logs-deposits`](https://github.com/DuyenLe0602/SharedShed/tree/integration/condition-logs-deposits) — Experimental Stripe rental/deposit processing combined with condition logs. The team reported problems during hosted Firestore testing; further investigation is needed.
- [`hardware-main-integration`](https://github.com/DuyenLe0602/SharedShed/tree/hardware-main-integration) — Earlier Raspberry Pi integration retained for reference. Use the newer hardware implementation in `main` as the starting point.
