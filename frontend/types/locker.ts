export type LockerStatus =
  | "available"
  | "reserved"
  | "occupied"
  | "maintenance";

export type Locker = {
  lockerId: string;
  lockerNumber: number;

  status: LockerStatus;

  currentReservationId: string | null;

  currentUserUid: string | null;
};