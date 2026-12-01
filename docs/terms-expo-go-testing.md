# Testing Terms and Conditions in Expo Go

Use the [local Firebase emulator guide](local-firebase-emulators.md) to install
dependencies and start the emulator and Expo processes. Follow its LAN setup
when using a physical phone. Verify the app displays
`LOCAL EMULATORS · demo-sharedshed-terms` before testing.

## Test checklist

1. Sign in as the synthetic borrower:
   `borrower@sharedshed.test`, password `SharedShedLocal123!`.
   If no current acceptance exists, Continue must remain disabled until the
   agreement is checked. Accept and verify `termsAcceptances/{uid}` stores
   version `2026-11-15.2` and a server timestamp.
2. Sign out/in or fully restart Expo Go while emulators remain running.
   Existing acceptance must remain valid without replacing its timestamp.
   Profile → Terms and Conditions is read-only.
3. Create a new synthetic account. Decline the agreement and confirm the user
   returns to login without an acceptance record. Sign in, accept, and continue.
4. In the disposable local Emulator UI, change the stored version to
   `older-version`. Confirm the app requests acceptance again. An offline or
   failed acceptance write must not grant access.

Local data survives a clean emulator shutdown, so a previously used fixture
account may already have accepted. Use a new test account when checking first-use
behavior. Native sign-in persistence does not replace server verification of Terms.

If a permission error occurs, check the selected project, signed-in account,
agreement version, and loaded rules. See [Terms implementation](terms-of-service.md).
A hosted acceptance test writes a real document; use the isolated emulator for
the checklist above.
