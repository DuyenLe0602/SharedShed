# Deployment guide

This guide updates the existing Firebase project `sharedshed-a21bd` from the
current source. Run commands from the repository root. App-store publishing and
Raspberry Pi installation are separate from Firebase deployment.

## Prepare

Use Node.js 22 (22.13 or newer), the Firebase CLI, and an account with deployment
access to the project. The project needs billing enabled for Cloud Functions.

```sh
firebase login
firebase functions:list --project sharedshed-a21bd
npm ci --prefix frontend
npm ci --prefix functions
npm test --prefix frontend
npm run build --prefix functions
```

Resolve failed checks before deploying. Review the live Functions list against
the intended changes. For rules and locker changes, also run the emulator checks
in [local Firebase emulators](local-firebase-emulators.md).

## Deploy

The following commands deploy the rules and the Functions exported by the current
source in small groups. Run one command at a time and stop if it fails. Explicit
Function names leave unrelated deployed Functions outside this update.

```sh
firebase deploy --project sharedshed-a21bd --only "firestore:rules,storage"
firebase deploy --project sharedshed-a21bd --only "functions:manageListing,functions:getAdminDispute,functions:listAdminDisputes,functions:resolveAdminDispute"
firebase deploy --project sharedshed-a21bd --only "functions:assignLockerAndCreateDropoffPasscode,functions:completeLenderDropoff,functions:completeBorrowerPickup,functions:startBorrowerReturn"
firebase deploy --project sharedshed-a21bd --only "functions:completeBorrowerReturn,functions:completeLenderRetrieval,functions:recoverLockerAccess,functions:issueDueInitialPasscodes"
```

`firebase.json` rebuilds Functions before deployment. The Functions package's
`npm run deploy` script deploys only `manageListing`; it does not update the full
backend. Do not accept unexpected Function deletions. See the
[Firebase deployment reference](https://firebase.google.com/docs/functions/manage-functions).

Deployment does not create locker inventory or activate its configuration.
Before changing an existing locker deployment, follow the
[controlled cutover](smart-locker-cutover.md) and check the current
[lifecycle requirements](smart-locker-lifecycle.md). Do not reset occupied lockers.

## Verify

- Confirm the selected Functions are deployed and check Firebase logs for errors.
- Start the app using the [project setup](../README.md), with emulator mode off.
  Use designated test accounts and listings to check sign-in, listing management,
  condition photos, and the reservation workflow.
- Test physical handoffs with the configured Pi; a successful Firebase deployment
  alone does not verify the locks. See [Raspberry Pi setup](hardware-setup.md).
- Record the source commit, deployment date, and checks performed for the team.

