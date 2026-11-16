# Testing Terms and Conditions in Expo Go

Use this feature worktree for local testing. The Firestore acceptance rules are
already deployed to `sharedshed-a21bd`; no new Cloud Functions are needed. The
commands below use isolated emulators and do not change production data.

Dependencies are already installed locally. A fresh checkout needs `npm ci` in
`functions` and `frontend`, Firebase CLI, Java 21, and Node 22 for the existing
Functions emulator. Auth persistence uses SDK-compatible AsyncStorage 2.2.0.

In a frontend terminal:

```sh
cd ~/Desktop/SharedShed-terms-of-service/frontend
npm run setup:emulator
npm exec --yes --package=node@22 -- npm run emulators -- --lan --host YOUR_MAC_LAN_IP
```

Use the IP printed by setup. In a second terminal:

```sh
cd ~/Desktop/SharedShed-terms-of-service/frontend
npm run start:emulator -- --lan --port 18081 --emulator-host YOUR_MAC_LAN_IP
```

Wait for `LOCAL FIXTURES READY`, fully close the previous Expo Go app, then scan
this new QR code. Verify `LOCAL EMULATORS · demo-sharedshed-terms`. Both devices
must be on the same trusted Wi-Fi, with Expo Go's iOS Local Network permission
allowed. If it says PRODUCTION, reopen using this worktree's QR code. Rerun setup
when the Mac's Wi-Fi/IP changes. An Expo tunnel does not tunnel Firebase emulators.

The Mac's previously verified LAN IP was `192.168.1.246`; use setup's current IP.
Check `http://YOUR_MAC_LAN_IP:14400/emulators` in iPhone Safari. JSON confirms the
Hub is reachable. If it fails, check Wi-Fi isolation, VPN and firewall settings.
Emulator UI is Mac-only at `http://127.0.0.1:14000`. Occupied ports cause startup to
stop; never stop or reuse another worktree's emulator session.

Existing synthetic account: `borrower@sharedshed.test`, password
`SharedShedLocal123!`. It must accept before entering Home. Acceptance is stored
at `termsAcceptances/{uid}`, version `2026-11-15.2`, with a server timestamp.
Create a new synthetic account to check decline and onboarding. See
[the feature guide](terms-of-service.md) for the short test checklist.

Keep emulators running while restarting Expo Go. On clean Ctrl+C, only this
worktree's emulator data is exported to ignored
`frontend/.cache/local-firebase-data/demo-sharedshed-terms` and imported next time.
Wait for export completion. No existing production backup or other worktree is used.
Native Auth persistence keeps sign-in; Terms still requires fresh server verification.

No administrator-ban or appeals workflow remains. The acceptance rule is deployed.
If production shows a Terms permission error, check the app project, signed-in
account, agreement version and active rules; do not assume a connection error or
relax permissions. A production acceptance test intentionally creates a Terms
document, so keep automated tests on the local environment above.
