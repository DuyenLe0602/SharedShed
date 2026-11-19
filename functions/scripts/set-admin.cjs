
const { initializeApp, applicationDefault } =
  require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

initializeApp({
  credential: applicationDefault(),
  projectId: "sharedshed-a21bd",
});

async function main() {
  const uid = process.argv[2];

  if (!uid || uid.includes("/")) {
    throw new Error("Provide a valid user UID.");
  }

  const auth = getAuth();
  const user = await auth.getUser(uid);

  // Preserve any existing custom claims.
  await auth.setCustomUserClaims(uid, {
    ...(user.customClaims ?? {}),
    admin: true,
  });

  console.log("Administrator claim assigned successfully.");
}

main().catch((error) => {
  console.error("Failed to assign admin claim:", error.message);
  process.exitCode = 1;
});
