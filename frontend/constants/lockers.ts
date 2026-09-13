export const LOCKER_IDS = {
  LOCKER_1: "locker_1",
  LOCKER_2: "locker_2",
  LOCKER_3: "locker_3",
  LOCKER_4: "locker_4",
} as const;

export const LOCKERS = [
  {
    lockerId: LOCKER_IDS.LOCKER_1,
    lockerNumber: 1,
  },
  {
    lockerId: LOCKER_IDS.LOCKER_2,
    lockerNumber: 2,
  },
  {
    lockerId: LOCKER_IDS.LOCKER_3,
    lockerNumber: 3,
  },
  {
    lockerId: LOCKER_IDS.LOCKER_4,
    lockerNumber: 4,
  },
] as const;

export type LockerId =
  (typeof LOCKERS)[number]["lockerId"];