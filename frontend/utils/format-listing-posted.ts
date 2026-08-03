type FirestoreDate = { toDate: () => Date } | Date | null | undefined;

export function formatListingPosted(createdAt: FirestoreDate, now = new Date()) {
  if (!createdAt) return "Posted just now";
  const created = createdAt instanceof Date ? createdAt : createdAt.toDate();
  const elapsedSeconds = Math.max(0, Math.floor((now.getTime() - created.getTime()) / 1000));
  if (elapsedSeconds < 60) return "Posted just now";
  const minutes = Math.floor(elapsedSeconds / 60);
  if (minutes < 60) return `Posted ${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Posted ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Posted yesterday";
  if (days < 7) return `Posted ${days} days ago`;
  return `Posted ${created.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
}
