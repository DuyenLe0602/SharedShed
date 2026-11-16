const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn } = require("node:child_process");

const {
  prepareEmulators,
  config,
  root,
  environmentHelpers,
  assertEmulatorPortsAvailable,
} = require("./lib/local-firebase.cjs");

const {
  seedLocalFirebase,
  accounts,
  password,
} = require("./lib/seed-local-firebase.cjs");

async function main() {
  const args = process.argv.slice(2);
  const lan = args.includes("--lan");
  const stripeSandbox = args.includes("--stripe-sandbox");

  const index = args.indexOf("--host");
  const host = index >= 0 ? args[index + 1] : "127.0.0.1";

  if (
    (index >= 0 && !host) ||
    args.some(
      (arg, i) =>
        !["--lan", "--host", "--stripe-sandbox"].includes(arg) &&
        !(index >= 0 && i === index + 1),
    )
  ) {
    throw new Error(
      "Use --lan --host YOUR_MAC_IP, or no flags for web-only localhost.",
    );
  }

  const helpers = environmentHelpers();
  const environment = helpers.resolveFirebaseEnvironment(
    "emulator",
    host,
    lan ? "ios" : "web",
  );

  if (!lan && host !== "127.0.0.1" && host !== "localhost") {
    throw new Error("A LAN host also requires --lan.");
  }

  // Validate that the LAN address belongs to this computer.
  if (
    lan &&
    !Object.values(os.networkInterfaces())
      .flat()
      .some((item) => item?.address === host && !item.internal)
  ) {
    throw new Error(
      "LAN host must be an address assigned to this computer. Rerun npm run setup:emulator.",
    );
  }

  // Prevent accidental connections to a production Firebase project.
  if (!/^demo-[a-z0-9-]+$/.test(config.projectId)) {
    throw new Error("Only an isolated demo project is permitted.");
  }

  await assertEmulatorPortsAvailable(lan);

  // Preserve local emulator data across restarts.
  const data = path.join(
    root,
    "frontend/.cache/local-firebase-data",
    config.projectId,
  );

  const imported = fs.existsSync(
    path.join(data, "firebase-export-metadata.json"),
  )
    ? ["--import", data]
    : [];

  // Preserve Stripe Sandbox configuration from our integration branch.
  const staged = prepareEmulators({
    lan,
    ui: true,
    stripeSandbox,
  });

  console.log(
    `LOCAL ONLY: ${config.projectId}; isolated Functions build: ${staged.temporary}`,
  );

  console.log(
    stripeSandbox
      ? "Stripe Sandbox explicitly selected; only test keys are accepted."
      : "Stripe collection is disabled; no Stripe API requests can run.",
  );

  console.log(
    "Current local rules were copied into the isolated project. Restart this command after changing rules or Functions.",
  );

  const child = spawn(
    "firebase",
    [
      "emulators:start",
      "--only",
      "auth,functions,firestore,storage",
      "--project",
      config.projectId,
      "--config",
      staged.configFile,
      ...imported,
      "--export-on-exit",
      data,
    ],
    {
      cwd: staged.temporary,
      stdio: "inherit",
    },
  );

  let exited = false;

  child.on("error", (error) => {
    exited = true;
    console.error(error.message);
    process.exitCode = 1;
  });

  child.on("exit", (code) => {
    exited = true;
    process.exitCode = code ?? 0;
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => child.kill(signal));
  }

  const deadline = Date.now() + 120000;

  while (!exited && Date.now() < deadline) {
    try {
      await helpers.checkFirebaseEmulators(environment, fetch, 3000);
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  if (exited) return;

  try {
    await helpers.checkFirebaseEmulators(environment);

    await seedLocalFirebase(host);

    console.log(`\nLOCAL FIXTURES READY — ${config.projectId}`);
    console.log(`Emulator UI: http://127.0.0.1:${config.ports.ui}`);

    console.log(
      `Test accounts: ${accounts.map((account) => account.email).join(", ")}; password: ${password}`,
    );

    console.log(
      `Expo web: npm run start:emulator -- --web --emulator-host ${host}`,
    );

    if (lan) {
      console.log(`Expo Go: npm run start:emulator -- --emulator-host ${host}`);
    }

    console.log(
      "This worktree's local data is saved on clean Ctrl+C and imported on restart. Re-seeding preserves existing consent, accounts and reservations.",
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    child.kill("SIGINT");
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
