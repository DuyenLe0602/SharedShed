import configuration from "./firebase-emulator-config.json";

export type FirebaseEnvironment = { mode: "production"; projectId: "sharedshed-a21bd" }
  | { mode: "emulator"; projectId: string; host: string; storageBucket: string; ports: typeof configuration.ports };

export function resolveFirebaseEnvironment(mode: string | undefined, host: string | undefined, platform: string): FirebaseEnvironment {
  if (mode === undefined || mode === "production") {
    if (host) throw new Error("Firebase emulator host is set without emulator mode. Select emulator mode or remove the host; no fallback is allowed.");
    return { mode: "production", projectId: "sharedshed-a21bd" };
  }
  if (mode !== "emulator") throw new Error("Invalid Firebase mode. Use emulator or production, or unset the mode for production.");
  if (!configuration.projectId.startsWith("demo-") || !configuration.storageBucket.startsWith(`${configuration.projectId}.`)) {
    throw new Error("Emulator mode requires the isolated demo project and bucket.");
  }
  const loopback = host === "localhost" || host === "127.0.0.1";
  const numbers = host?.split(".").map(Number);
  const privateIP = !!host && /^\d{1,3}(\.\d{1,3}){3}$/.test(host) && host === numbers?.join(".") && numbers?.every(part => part >= 0 && part <= 255)
    && (numbers[0] === 10 || (numbers[0] === 192 && numbers[1] === 168) || (numbers[0] === 172 && numbers[1] >= 16 && numbers[1] <= 31));
  if (!loopback && !privateIP) throw new Error("Set the emulator host to 127.0.0.1 for web or your Mac’s private LAN IPv4 address. Do not include a scheme, port, or path.");
  if (platform !== "web" && loopback) throw new Error("Expo Go requires your Mac’s LAN IP; localhost on an iPhone points to the phone. Restart with --emulator-host YOUR_MAC_IP.");
  return { mode: "emulator", projectId: configuration.projectId, storageBucket: configuration.storageBucket, host: host!, ports: configuration.ports };
}

/** Public, read-only/unauthenticated probes. No test account or data mutation. */
export async function checkFirebaseEmulators(environment: FirebaseEnvironment, request: typeof fetch = fetch, timeout = 15000) {
  if (environment.mode !== "emulator") return;
  const { host, ports, projectId, storageBucket } = environment;
  const origin = (port: number) => `http://${host}:${port}`;
  const probe = async (label: string, url: string, expected: number, init?: RequestInit) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await request(url, { ...init, signal: controller.signal });
      if (response.status !== expected) throw new Error(`Unexpected HTTP ${response.status}`);
      return await response.json();
    } catch (cause) {
      const status = cause instanceof Error && /^Unexpected HTTP \d{3}$/.test(cause.message) ? ` (${cause.message})` : "";
      throw new Error(`${label} emulator is unavailable or incorrectly configured at ${host}${status}. Production fallback is disabled.`);
    }
    finally { clearTimeout(timer); }
  };
  const hub = await probe("Hub", `${origin(ports.hub)}/emulators`, 200);
  for (const name of ["auth", "firestore", "storage", "functions"] as const) {
    if (hub[name]?.port !== ports[name]) throw new Error(`${name} emulator is missing or has the wrong port. Production fallback is disabled.`);
  }
  await Promise.all([
    probe("Auth", `${origin(ports.auth)}/emulator/v1/projects/${projectId}/config`, 200),
    probe("Firestore", `${origin(ports.firestore)}/v1/projects/${projectId}/databases/(default)/documents/sharedshed-emulator-probe/unavailable`, 403),
    probe("Storage", `${origin(ports.storage)}/v0/b/${storageBucket}/o?prefix=__sharedshed_probe__/`, 403),
    // This callable rejects before any document access when no Auth token exists.
    probe("Functions", `${origin(ports.functions)}/${projectId}/us-central1/assignLockerAndCreateDropoffPasscode`, 401, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: { reservationId: "emulator-health-check" } }),
    }),
  ]);
}
