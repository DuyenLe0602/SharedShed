import type { Timestamp } from "firebase/firestore";
export type TermsAcceptance = {
  acceptedTermsVersion?: string;
  acceptedTermsAt?: Timestamp;
};
