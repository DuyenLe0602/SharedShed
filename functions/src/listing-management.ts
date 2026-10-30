import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";

const TERMINAL = new Set(["completed", "declined", "cancelled", "expired"]);
const CATEGORIES = new Set(["power_tools", "hand_tools", "measuring_testing", "access_equipment", "lifting_moving", "cleaning_equipment", "safety_equipment", "other"]);
const EDITABLE = new Set(["title", "description", "category", "condition", "ratePerDay", "deposit", "lockerOnly", "imageUrls", "blockedDates"]);
type Data = FirebaseFirestore.DocumentData;
type DateRange = { startDate: string; endDate: string };

function fail(reason: string): never {
  throw new HttpsError("failed-precondition", "This listing cannot be changed in its current state.", { reason });
}
function validDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}
function overlaps(a: DateRange, b: DateRange) {
  return a.startDate <= b.endDate && a.endDate >= b.startDate;
}
function ownPhoto(url: unknown, uid: string, listingId: string, bucket: string) {
  if (typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    const emulatorHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
    const localEmulator = !!process.env.FIRESTORE_EMULATOR_HOST && !!emulatorHost
      && /^(127\.0\.0\.1|localhost):\d+$/.test(emulatorHost)
      && parsed.protocol === "http:" && parsed.host === emulatorHost;
    const match = parsed.pathname.match(/^\/v0\/b\/([^/]+)\/o\/(.+)$/);
    const parts = match ? decodeURIComponent(match[2]).split("/") : [];
    return ((parsed.protocol === "https:" && parsed.hostname === "firebasestorage.googleapis.com") || localEmulator)
      && !!match && decodeURIComponent(match[1]) === bucket
      && parts.length === 4 && parts[0] === "listings" && parts[1] === uid
      && parts[2] === listingId && !!parts[3] && ![".", ".."].includes(parts[3]);
  } catch { return false; }
}

function validateEdit(input: unknown, listing: Data, listingId: string, bucket: string) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new HttpsError("invalid-argument", "Listing details are required.");
  const data = input as Data;
  const lockerFit = data.lockerFit === undefined ? listing.lockerFit : data.lockerFit;
  if ((lockerFit !== undefined && !["standard", "large", "oversized"].includes(lockerFit))
      || (lockerFit === "oversized" && data.lockerOnly)
      || Object.keys(data).some(key => key !== "lockerFit" && !EDITABLE.has(key))
      || Object.keys(data).filter(key => key !== "lockerFit").length !== EDITABLE.size
      || typeof data.title !== "string" || data.title.trim().length < 3 || data.title.trim().length > 80
      || typeof data.description !== "string" || data.description.trim().length < 10 || data.description.trim().length > 1000
      || !CATEGORIES.has(data.category) || !["New", "Like New", "Good", "Fair", "Poor"].includes(data.condition)
      || typeof data.ratePerDay !== "number" || !Number.isFinite(data.ratePerDay) || data.ratePerDay <= 0 || data.ratePerDay > 10000
      || !(data.deposit === null || (typeof data.deposit === "number" && Number.isFinite(data.deposit) && data.deposit >= 0 && data.deposit <= 100000
        && data.deposit === Math.round(data.deposit * 100) / 100))
      || typeof data.lockerOnly !== "boolean" || !Array.isArray(data.imageUrls) || data.imageUrls.length < 1 || data.imageUrls.length > 5
      || data.imageUrls.some((url: unknown) => typeof url !== "string" || url.length > 4096
        || (!(listing.imageUrls ?? []).includes(url) && !ownPhoto(url, listing.ownerUid, listingId, bucket)))
      || !Array.isArray(data.blockedDates) || data.blockedDates.length > 100
      || data.blockedDates.some((range: Data) => !range || Object.keys(range).some(key => !["startDate", "endDate"].includes(key))
        || !validDate(range.startDate) || !validDate(range.endDate) || range.startDate > range.endDate)) {
    throw new HttpsError("invalid-argument", "Check the listing details, photos, prices, and dates.");
  }
  const { blockedDates, ...details } = data;
  return { details: { ...details, ...(lockerFit ? { lockerFit } : {}), title: data.title.trim(), description: data.description.trim() }, blockedDates: blockedDates as DateRange[] };
}

/** Owner mutations serialize with client reservations by reading and writing the listing. */
export async function manageOwnerListing(
  db: Firestore, uid: string, input: Data, bucket: string,
) {
  const { listingId, action, expectedVersion } = input;
  if (typeof listingId !== "string" || !listingId.trim() || listingId.includes("/")
      || !["inspect", "edit", "pause", "make_available", "delete"].includes(action)) {
    throw new HttpsError("invalid-argument", "Choose a listing and a supported action.");
  }
  return db.runTransaction(async tx => {
    const ref = db.collection("listings").doc(listingId);
    const listing = (await tx.get(ref)).data();
    if (!listing) throw new HttpsError("not-found", "Listing was not found.", { reason: "listing_missing" });
    if (listing.ownerUid !== uid) throw new HttpsError("permission-denied", "Only the listing owner can manage it.");
    if (listing.status === "deleted") {
      if (action === "delete" || action === "inspect") return { listingId, action, managementVersion: listing.managementVersion ?? 0, status: "deleted", canDelete: false, reason: "deleted" };
      fail("deleted");
    }
    if (!["available", "paused", "reserved", "archived"].includes(listing.status)) fail("unresolved_dates");
    if (action !== "inspect" && (!Number.isInteger(expectedVersion) || expectedVersion !== (listing.managementVersion ?? 0))) {
      throw new HttpsError("aborted", "The listing changed. Reload it before trying again.");
    }
    const patch: Data = { managementVersion: (listing.managementVersion ?? 0) + 1, reservationSnapshotVersion: 1, updatedAt: FieldValue.serverTimestamp() };
    if (action === "pause" || action === "make_available") {
      tx.update(ref, { ...patch, status: action === "pause" ? "paused" : "available" });
      return { listingId, action, managementVersion: patch.managementVersion, status: action === "pause" ? "paused" : "available" };
    }
    const reservations = await tx.get(db.collection("reservations").where("listingId", "==", listingId));
    if (action === "inspect" || action === "delete") {
      let reason = reservations.docs.some(doc => doc.data().status === "pending") ? "pending"
        : reservations.docs.some(doc => !TERMINAL.has(doc.data().status)
          || ["needs_review", "overdue"].includes(doc.data().cleanupState)
          || !(doc.data().paymentStatus === "not_required" || doc.data().paymentStatus === "refunded"
            || (doc.data().status === "completed" && doc.data().paymentStatus === "paid"))) ? "active" : "";
      const ids = new Set(reservations.docs.map(doc => doc.id));
      const lockers = await tx.get(db.collection("lockers"));
      if (!reason && (lockers.docs.some(doc => ids.has(doc.data().currentReservationId))
          || reservations.docs.some(doc => doc.data().lockerId && !lockers.docs.some(locker => locker.id === doc.data().lockerId)))) reason = "locker";
      for (let offset = 0; !reason && offset < reservations.docs.length; offset += 30) {
        const codes = await tx.get(db.collection("passcodes").where("reservationId", "in", reservations.docs.slice(offset, offset + 30).map(doc => doc.id)));
        if (codes.docs.some(doc => doc.data().status === "active")) reason = "locker";
      }
      if (!reason && (!Array.isArray(listing.unavailableDateRanges)
          || listing.unavailableDateRanges.some((range: Data) => range.status !== "blocked" && !ids.has(range.reservationId)))) reason = "unresolved_dates";
      if (action === "inspect") return { listingId, action, managementVersion: listing.managementVersion ?? 0, status: listing.status, canDelete: !reason, reason };
      if (reason) fail(reason);
      // A permanent tombstone retains every historical reference and photo.
      tx.update(ref, { ...patch, status: "deleted", deletedAt: FieldValue.serverTimestamp() });
      return { listingId, action, managementVersion: patch.managementVersion, status: "deleted" };
    }
    const { details, blockedDates } = validateEdit(input.details, listing, listingId, bucket);
    if (!Array.isArray(listing.unavailableDateRanges)) fail("unresolved_dates");
    const reserved = listing.unavailableDateRanges.filter((range: Data) => range.status !== "blocked");
    const unresolved = reservations.docs.filter(doc => !TERMINAL.has(doc.data().status));
    if (blockedDates.some(range => reserved.some((existing: DateRange) => overlaps(range, existing))
        || unresolved.some(doc => overlaps(range, doc.data() as DateRange)))) fail("booked_dates");

    // Preserve legacy transaction presentation without changing reservation documents.
    // New clients already save the same immutable details when requesting an item.
    const legacy = reservations.docs.filter(doc => !doc.data().listingSnapshot);
    const snapshots = legacy.length ? await tx.getAll(...legacy.map(doc => db.collection("reservationListingSnapshots").doc(doc.id))) : [];
    const missing = snapshots.filter(doc => !doc.exists);
    if (missing.length > 400) fail("history_limit"); // Keep the mutation within Firestore's atomic write budget.
    for (const snapshot of missing) {
      const reservation = reservations.docs.find(doc => doc.id === snapshot.id)!.data();
      tx.create(snapshot.ref, { source: "legacy_listing_at_first_edit", listing: { ...listing, listingId, unavailableDateRanges: [],
        ...(reservation.ratePerDaySnapshot !== undefined ? { ratePerDay: reservation.ratePerDaySnapshot } : {}),
        ...(reservation.depositSnapshot !== undefined ? { deposit: reservation.depositSnapshot } : {}) },
      });
    }
    tx.update(ref, { ...patch, ...details, unavailableDateRanges: [...reserved,
      ...blockedDates.map((range, index) => ({ ...range, status: "blocked", reservationId: `owner-block-${index}` }))] });
    return { listingId, action, managementVersion: patch.managementVersion, status: listing.status };
  });
}
