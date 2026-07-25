## Repository structure

- `frontend/` — Expo and React Native application
- `backend/` — API, Firebase server integration, and PostgreSQL
- `locker/` — Raspberry Pi code and physical locker design
- `docs/` — project-wide documentation

## Running the frontend

cd frontend   
npm install   
npx expo start   

This prevents developers from running `npm install` in the wrong directory.

---

## Running Firebase emulator

firebase emulators:start --only dataconnect






## Test the Firebase Profile Changes

These changes connect user profiles to Firebase Authentication, Firebase Data Connect, PostgreSQL, and Firebase Storage.

### Install prerequisites

Use the instructions for your operating system.

#### Windows

Open PowerShell as an administrator:

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.LTS -e
winget install --id PostgreSQL.PostgreSQL.17 -e
npm install -g firebase-tools
```

Restart PowerShell after installation.

#### macOS

Open Terminal.

Install Homebrew if it is not already installed:

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

Install the prerequisites:

```bash
brew install git node@24 postgresql@17
npm install -g firebase-tools
```

Start PostgreSQL:

```bash
brew services start postgresql@17
```

#### Linux — Ubuntu or Debian

Open a terminal:

```bash
sudo apt update
sudo apt install -y git curl postgresql postgresql-contrib
```

Install NVM and the Node.js LTS version:

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.6/install.sh | bash
source ~/.bashrc
nvm install --lts
```

Install the Firebase CLI:

```bash
npm install -g firebase-tools
```

Start PostgreSQL:

```bash
sudo systemctl enable --now postgresql
```

### Verify the installations

```bash
git --version
node --version
npm --version
firebase --version
psql --version
```

### Clone the project

```bash
git clone <REPOSITORY-URL>
cd SharedShed
git switch feature/firebase-data-connect-setup
```

Replace `<REPOSITORY-URL>` with the GitHub repository URL.

### Install project dependencies

```bash
cd frontend
npm install
cd ..
```

### Log in to Firebase

```bash
firebase login
firebase projects:list
```

The tester must have access to the SharedShed Firebase project.

### Start Data Connect

From the repository root:

```bash
firebase emulators:start --only dataconnect
```

Leave this terminal running.

### Start Expo

Open a second terminal:

```bash
cd SharedShed/frontend
npx expo start
```

Press `w` to open the web version.

### Check TypeScript

From the `frontend` directory:

```bash
npx tsc --noEmit
```

No output means there are no TypeScript errors.

### Test the profile workflow

Use a new test email address.

1. Create an account.
2. Complete profile setup.
3. Add a profile photo.
4. Confirm the app opens the home screen.
5. Open the profile page.
6. Edit the display name, bio, or location.
7. Press **Save**.
8. Confirm the changes appear immediately.
9. Refresh the page.
10. Confirm the information and profile photo are still present.
11. Log out and sign back in.
12. Confirm profile setup is not shown again.




## EXPO BOILERPLATE
# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.
