## Current Workflow

1. The lender lists an item.

2. The borrower selects the item from the Browse tab and submits a request for specific dates.

3. The lender reviews the request in the Reservations tab under the Lending section and approves or declines it.

4. When the lender hands the item over to the borrower, the lender presses **Lend Out** in the Lending section.

5. When the borrower is finished with the item, the borrower presses **Ready to Return** in the Borrowing section.

6. After the lender receives the returned item, the lender presses **Confirm Return** in the Lending section.

Steps 4 and 6 represent the Item Condition "check out/check in" where the users take pictures of the items for record purposes and disputes that will be implemented in the future. 

## Repository structure

- `frontend/` — Expo application and Firebase client integration
- `locker/` — Raspberry Pi and smart-locker software
- `docs/` — architecture, database references, and project documentation

## Running the frontend
```
cd frontend
npm install
npx expo start
```

This prevents developers from running `npm install` in the wrong directory.

If there is an issue with the Expo Go app timing out on your phone after scanning the QR code try the following instead:

```
cd frontend
npx expo start --tunnel --clear
```

---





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

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
