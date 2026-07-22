import { useEffect, useState } from "react";
import { isUsernameAvailable } from "@/services/user-profile";
import { getUsernameError, normalizeUsername } from "@/utils/auth-validation";

type Availability = "idle" | "checking" | "available" | "taken" | "error";

export function useUsernameAvailability(value: string, currentUid?: string) {
  const normalized = normalizeUsername(value);
  const validationError = getUsernameError(normalized);
  const [status, setStatus] = useState<Availability>("idle");

  useEffect(() => {
    if (validationError) {
      setStatus("idle");
      return;
    }
    let active = true;
    setStatus("checking");
    const timer = setTimeout(async () => {
      try {
        const available = await isUsernameAvailable(normalized, currentUid);
        if (active) setStatus(available ? "available" : "taken");
      } catch {
        if (active) setStatus("error");
      }
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [normalized, validationError, currentUid]);

  return { normalized, validationError, status, available: status === "available" };
}
