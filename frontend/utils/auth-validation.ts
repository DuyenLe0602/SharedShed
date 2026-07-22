export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;

export function normalizeUsername(value: string) {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function isValidDisplayName(value: string) {
  const length = value.trim().length;
  return length >= 2 && length <= 50;
}

export const passwordRequirements = [
  { key: "length", label: "At least 8 characters", test: (value: string) => value.length >= 8 },
  { key: "uppercase", label: "Uppercase letter", test: (value: string) => /[A-Z]/.test(value) },
  { key: "lowercase", label: "Lowercase letter", test: (value: string) => /[a-z]/.test(value) },
  { key: "number", label: "Number", test: (value: string) => /\d/.test(value) },
  { key: "special", label: "Special character", test: (value: string) => /[^A-Za-z0-9]/.test(value) },
] as const;

export function isStrongPassword(value: string) {
  return passwordRequirements.every((requirement) => requirement.test(value));
}

export function getUsernameError(value: string, required = true) {
  const username = normalizeUsername(value);
  if (!username) return required ? "Username is required." : null;
  if (username.length < USERNAME_MIN_LENGTH || username.length > USERNAME_MAX_LENGTH) {
    return `Username must be ${USERNAME_MIN_LENGTH}–${USERNAME_MAX_LENGTH} characters.`;
  }
  if (!/^[a-z0-9._]+$/.test(username)) {
    return "Use lowercase letters, numbers, periods, or underscores only.";
  }
  return null;
}
