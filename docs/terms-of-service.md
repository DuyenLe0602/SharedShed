# Terms and Conditions

The application includes a Terms screen, an initially unchecked agreement,
versioned Firebase acceptance, and a protected navigation gate. Profile links
to the same agreement.

## Implementation

- `frontend/constants/terms.ts` contains the agreement and current version
  `2026-11-15.2`.
- `termsAcceptances/{uid}` stores `acceptedTermsVersion` and `acceptedTermsAt`.
  Writes use a server timestamp.
- Firestore rules restrict acceptance access to the signed-in user, validate the
  fields/version/timestamp, and prevent re-timestamping the current version.
  The service skips an already-current acceptance.
- `TermsProvider` requires a fresh server result before opening protected routes.
  Failed writes or unavailable Firebase do not grant access. Decline signs out.
- Reading the agreement from Profile does not write another acceptance.
  Publishing a revised agreement requires updating both the app version constant
  and the acceptance rule.

The navigation gate protects this application's routes; it does not add
API-wide consent checks to existing Cloud Functions. Permanent termination is
agreement text, not an implemented automatic ban or appeals workflow. The Terms
feature itself does not require Cloud Functions or assign administrator roles.

## Local verification

Follow [Testing Terms in Expo Go](terms-expo-go-testing.md) for the manual
checklist and [local Firebase setup](local-firebase-emulators.md) for startup.

From `frontend/`, with dependencies and emulator prerequisites installed:

```sh
npm test
npx tsc --noEmit
npm run lint
npm run test:terms:rules
```

The focused runner uses an isolated demo project. Physical device behavior and
the active hosted rules require separate verification; repository contents do
not establish which rules are currently deployed.
