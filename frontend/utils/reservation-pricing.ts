export function agreedRate(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? `$${value.toFixed(2)}` : "Not recorded";
}
export function agreedDeposit(value: unknown) {
  return value === null ? "No deposit" : agreedRate(value);
}
