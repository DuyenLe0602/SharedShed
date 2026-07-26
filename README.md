# SharedShed

SharedShed is a community tool-lending application built with React Native, Expo, Firebase, and SQL Connect.

## Project Structure

```text
SharedShed/
├── frontend/          # Expo application
├── backend/           # SQL Connect schema and operations
├── locker/            # Raspberry Pi and locker code
├── docs/              # Documentation and diagrams
├── firebase.json
├── storage.rules
└── README.md
```

## Development Setup

During development:

```text
Firebase Authentication → Cloud
Firebase Storage        → Cloud
SQL Connect database    → Local emulator
Expo application        → Local computer
```

The SQL Connect emulator must be running before testing login, profiles, or listings.

## Requirements

Install:

* Git
* Node.js
* Visual Studio Code
* Firebase CLI

Install the Firebase CLI on any operating system:

```bash
npm install -g firebase-tools
```

Check that everything is installed:

```bash
node --version
npm --version
firebase --version
```

## First-Time Setup

### 1. Clone the repository

<table>
  <thead>
    <tr>
      <th>Windows PowerShell</th>
      <th>macOS / Linux</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>
        <pre><code>git clone &lt;repository-url&gt;
cd SharedShed</code></pre>
      </td>
      <td>
        <pre><code>git clone &lt;repository-url&gt;
cd SharedShed</code></pre>
      </td>
    </tr>
  </tbody>
</table>

Replace `<repository-url>` with the GitHub repository URL.

### 2. Install frontend dependencies

<table>
  <thead>
    <tr>
      <th>Windows PowerShell</th>
      <th>macOS / Linux</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>
        <pre><code>cd frontend
npm install
cd ..</code></pre>
      </td>
      <td>
        <pre><code>cd frontend
npm install
cd ..</code></pre>
      </td>
    </tr>
  </tbody>
</table>

### 3. Connect to Firebase

Run these commands from the repository root:

```bash
firebase login
firebase use sharedshed-a21bd
```

The signed-in Google account must have access to the SharedShed Firebase project.

### 4. Generate the SQL Connect SDK

```bash
firebase dataconnect:sdk:generate
```

The generated SDK is stored in:

```text
frontend/src/dataconnect-generated/
```

### 5. Check for TypeScript errors

<table>
  <thead>
    <tr>
      <th>Windows PowerShell</th>
      <th>macOS / Linux</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>
        <pre><code>cd frontend
npx tsc --noEmit
cd ..</code></pre>
      </td>
      <td>
        <pre><code>cd frontend
npx tsc --noEmit
cd ..</code></pre>
      </td>
    </tr>
  </tbody>
</table>

A successful check finishes without displaying TypeScript errors.

---

## Starting the Project

Use two terminals. Start the Firebase emulators before starting Expo.

### Terminal 1: Start Firebase Emulators

Run this command from the repository root.

<table>
  <thead>
    <tr>
      <th>Windows PowerShell</th>
      <th>macOS / Linux</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>
        <pre><code>cd C:\path\to\SharedShed
firebase emulators:start</code></pre>
      </td>
      <td>
        <pre><code>cd /path/to/SharedShed
firebase emulators:start</code></pre>
      </td>
    </tr>
  </tbody>
</table>

Wait until SQL Connect reports that it is ready.

The local SQL Connect endpoint is normally:

```text
127.0.0.1:9399
```

Leave this terminal running.

### Terminal 2: Start Expo

<table>
  <thead>
    <tr>
      <th>Windows PowerShell</th>
      <th>macOS / Linux</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>
        <pre><code>cd C:\path\to\SharedShed\frontend
npx expo start</code></pre>
      </td>
      <td>
        <pre><code>cd /path/to/SharedShed/frontend
npx expo start</code></pre>
      </td>
    </tr>
  </tbody>
</table>

Common Expo commands:

```text
w    Open the web application
a    Open Android
r    Reload the application
```

### Startup Order

```text
1. Start the Firebase emulators
2. Wait for SQL Connect to become ready
3. Start Expo in a second terminal
4. Open the application
```

Login, profiles, and listings may not work when the SQL Connect emulator is not running.

---

## SQL Connect Changes

Regenerate the SDK after changing files in:

```text
backend/dataconnect/schema/
backend/dataconnect/app/queries.gql
backend/dataconnect/app/mutations.gql
backend/dataconnect/app/connector.yaml
```

### Regenerate and verify

<table>
  <thead>
    <tr>
      <th>Windows PowerShell</th>
      <th>macOS / Linux</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>
        <pre><code>firebase dataconnect:sdk:generate

cd frontend
npx tsc --noEmit
cd ..</code></pre> </td> <td> <pre><code>firebase dataconnect:sdk:generate

cd frontend
npx tsc --noEmit
cd ..</code></pre> </td> </tr>

  </tbody>
</table>

Do not manually edit files in:

```text
frontend/src/dataconnect-generated/
```

---

## (SKIP THIS SECTION FOR NOW TO BE USED IN THE FUTURE) Shared Emulator Data

A shared seed snapshot gives each teammate the same starting SQL data.

The snapshot is copied to each developer's local emulator. Changes are not automatically synchronized between teammates.

### Start with shared seed data

<table>
  <thead>
    <tr>
      <th>Windows PowerShell</th>
      <th>macOS / Linux</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>
        <pre><code>firebase emulators:start --import backend\dataconnect\seed-data</code></pre>
      </td>
      <td>
        <pre><code>firebase emulators:start --import backend/dataconnect/seed-data</code></pre>
      </td>
    </tr>
  </tbody>
</table>

### Export a new shared snapshot

Run this while the emulator is running:

<table>
  <thead>
    <tr>
      <th>Windows PowerShell</th>
      <th>macOS / Linux</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>
        <pre><code>firebase emulators:export --only dataconnect backend\dataconnect\seed-data</code></pre>
      </td>
      <td>
        <pre><code>firebase emulators:export --only dataconnect backend/dataconnect/seed-data</code></pre>
      </td>
    </tr>
  </tbody>
</table>

Only fake development data should be committed to the repository.

---

## Common Fixes

### Login or listings do not work

Confirm that the Firebase emulators are running from the repository root:

```bash
firebase emulators:start
```

Firebase Authentication may succeed while the SQL profile or listing request fails.

### App changes do not appear

Restart Expo with a cleared cache:

<table>
  <thead>
    <tr>
      <th>Windows PowerShell</th>
      <th>macOS / Linux</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>
        <pre><code>cd frontend
npx expo start --clear</code></pre>
      </td>
      <td>
        <pre><code>cd frontend
npx expo start --clear</code></pre>
      </td>
    </tr>
  </tbody>
</table>

### TypeScript errors after database changes

<table>
  <thead>
    <tr>
      <th>Windows PowerShell</th>
      <th>macOS / Linux</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>
        <pre><code>firebase dataconnect:sdk:generate

cd frontend
npx tsc --noEmit</code></pre> </td> <td> <pre><code>firebase dataconnect:sdk:generate

cd frontend
npx tsc --noEmit</code></pre> </td> </tr>

  </tbody>
</table>

### Firebase Storage returns a 403 error

Deploy the latest Storage rules:

```bash
firebase deploy --only storage --project sharedshed-a21bd
```

Then check the active rules in:

```text
Firebase Console → Storage → Rules
```

---

## Development Notes

* Firebase Authentication and Firebase Storage currently use the shared cloud project.
* SQL Connect currently uses the local emulator.
* Local SQL data does not appear in the SQL Connect production dashboard.
* Images are stored in Firebase Storage.
* SQL stores image paths instead of image files.
* Do not manually edit generated SQL Connect SDK files (`frontend/src/dataconnect-generated`).
* Keep `firebase.json`, `.firebaserc`, and `storage.rules` in the repository root.
