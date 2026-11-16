// Bump together with the acceptance version in firestore.rules.
export const CURRENT_TERMS_VERSION = "2026-11-15.2";
export const TERMS_SECTIONS = [
  { title: "About SharedShed", text: "SharedShed is a university senior design prototype for sharing items. Please read and accept these Terms and Conditions before using the app." },
  { title: "Allowed and prohibited items", text: "Only legal, safe, non-perishable items are allowed in SharedShed lockers. Weapons, firearms, ammunition, explosives, drugs, controlled substances, alcohol, tobacco, vaping products, food, beverages, perishables, hazardous materials, stolen goods, and any other illegal or unsafe items are prohibited." },
  { title: "Agreement and violations", text: "By accepting, you agree to follow this policy. Serious violations may result in permanent account termination. Your acceptance version and timestamp are saved. You only need to accept again when the terms version changes. If you decline, you will be signed out and cannot access protected app features." },
] as const;
