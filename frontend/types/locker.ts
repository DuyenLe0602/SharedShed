export type LockerStatus =
  | "available"
  | "reserved"
  | "occupied"
  | "maintenance";

export type Locker = {
  lockerId: string;
  lockerNumber: number;
  sizeClass?: "standard" | "large";
  configurationVersion?: number;
  dimensionsVerified?: boolean;
  dimensionsInches?: { width: number; height: number; depth: number };

  status: LockerStatus;

  currentReservationId: string | null;

  currentUserUid: string | null;
};