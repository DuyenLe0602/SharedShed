# Terms and Conditions

Feature branch: `feature/terms-of-service`. The Firestore acceptance rules have
been deployed to `sharedshed-a21bd` and verified against this branch. The frontend
is being prepared for merge.

The feature contains only a Terms screen, an initially unchecked agreement,
versioned Firebase acceptance, a protected app navigation gate, and the requested
prohibited-items/permanent-termination policy. Profile links to the same agreement.

## Minimal implementation

- `frontend/constants/terms.ts` contains the agreement and current version
  `2026-11-15.2`. The version changed because the agreement was simplified.
- `termsAcceptances/{uid}` contains only `acceptedTermsVersion` and
  `acceptedTermsAt`. The app uses `serverTimestamp()`, never the device clock.
- Firebase Authentication identifies the user. Firestore rules allow only that
  user to read/write their acceptance, validate the exact fields/version and server
  timestamp, disallow collection listing/deletion, and prevent re-timestamping the
  current version. The service transaction skips already-current acceptance.
- `TermsProvider` requires a fresh server result. The root navigator keeps new and
  existing users out of protected app routes until current acceptance is verified.
  Failed writes or unavailable Firebase never grant access. Decline signs out.
- Reading from Profile does not write or ask for acceptance again. A newer version
  prompts for a new, initially unchecked agreement. Update the app constant and
  acceptance rule together when publishing a revised agreement.

There are no new Cloud Functions, administrator roles, bans, suspension timers,
audit collections, appeals, or automatic moderation. Permanent termination is a
policy statement, not a new enforcement feature. The prior unshipped `accountAccess`
records are not used or deleted; acceptance now has its own Terms-only document.

All existing Functions and Storage rules match main. Existing Firestore security
is preserved verbatim outside the new acceptance match. The navigation gate controls
this app's supported routes; it does not add API-wide consent checks to existing
Functions. Existing authentication, participant/owner permissions, dispute rules,
Smart Locker behavior, Stripe integration, and password recovery are unchanged.

## Test in the actual SharedShed app

Use this worktree's corrected frontend in Expo Go with local emulators; see
[the short Expo Go guide](terms-expo-go-testing.md) for the commands. The existing
emulator stack includes the application's pre-existing Functions and Storage so the
rest of SharedShed can run; Terms itself requires only Auth and Firestore.

1. Sign in as a seeded existing borrower. Continue must start disabled. Accept,
   verify the two fields in Emulator UI, and reach Home.
2. Sign out/in or fully restart Expo Go with emulators still running. It must keep
   the acceptance and timestamp. Profile → Terms and Conditions is read-only.
3. Create a synthetic new account. Decline: return to login, stay signed out on
   restart, and save no acceptance. Sign in and accept to continue onboarding.
4. In this disposable emulator only, change the saved version to `older-version`.
   The app must require a new unchecked agreement. A failed/offline save must never
   allow protected navigation. Reconnect and retry.

The scoped acceptance rule is deployed and its active source exactly matches
this branch. Existing permissions were preserved. No new Cloud Functions or
Storage rules deployment was required, and no production documents were changed
by that deployment. Switch the frontend to production deliberately before a live
acceptance test; the emulator setup below remains the default local test path.

## Local checks

From frontend, with pinned dependencies installed and Firebase CLI/Java available:

```sh
npm test
npx tsc --noEmit
npm run lint
npm run test:terms:rules
```

The focused runner uses a fresh demo project and ports. It checks acceptance
privacy, version and timestamp validation, real native Auth restoration, and decline.
Existing Auth persistence and isolated emulator setup fixes remain in place.
Physical iPhone UI/network verification is still a manual check.
