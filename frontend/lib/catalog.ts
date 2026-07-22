export const CATALOG_CATEGORIES = ["All", "Tools", "Gardening", "Electronics", "Sports", "Other"] as const;
export type CatalogCategory = (typeof CATALOG_CATEGORIES)[number];

export type CatalogItem = {
  id: string;
  title: string;
  category: Exclude<CatalogCategory, "All">;
  condition: string;
  availability: "Available" | "Unavailable";
  imageUrl: string;
  description: string;
};

const mockCatalogItems: CatalogItem[] = [
  { id: "cordless-drill", title: "Cordless Drill Set", category: "Tools", condition: "Excellent", availability: "Available", imageUrl: "https://images.unsplash.com/photo-1504148455328-c376907d081c?auto=format&fit=crop&w=900&q=80", description: "A reliable 20V drill with two batteries, charger, and a compact bit set for everyday repairs." },
  { id: "garden-tiller", title: "Electric Garden Tiller", category: "Gardening", condition: "Good", availability: "Available", imageUrl: "https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=900&q=80", description: "Lightweight electric tiller that is ideal for refreshing small vegetable beds and flower gardens." },
  { id: "portable-projector", title: "Portable Projector", category: "Electronics", condition: "Like new", availability: "Unavailable", imageUrl: "https://images.unsplash.com/photo-1478720568477-152d9b164e26?auto=format&fit=crop&w=900&q=80", description: "Compact HD projector with HDMI input, built-in speaker, and a soft carrying case for movie nights." },
  { id: "camping-tent", title: "Four-Person Camping Tent", category: "Sports", condition: "Good", availability: "Available", imageUrl: "https://images.unsplash.com/photo-1504851149312-7a075b496cc7?auto=format&fit=crop&w=900&q=80", description: "Weather-resistant tent with a roomy vestibule, ground tarp, stakes, and setup instructions." },
  { id: "step-ladder", title: "Six-Foot Step Ladder", category: "Other", condition: "Good", availability: "Available", imageUrl: "https://images.unsplash.com/photo-1503387762-592deb58ef4e?auto=format&fit=crop&w=900&q=80", description: "Sturdy aluminum step ladder for household projects, changing bulbs, and reaching high shelves." },
  { id: "circular-saw", title: "Circular Saw", category: "Tools", condition: "Fair", availability: "Unavailable", imageUrl: "https://images.unsplash.com/photo-1572981779307-38b8cabb2407?auto=format&fit=crop&w=900&q=80", description: "Corded circular saw with an adjustable cutting depth and a recently replaced blade." },
];

// Replace this provider with a Firestore query when the catalog collection is connected.
export function getCatalogItems(): CatalogItem[] { return mockCatalogItems; }
export function getCatalogItemById(id: string): CatalogItem | undefined { return getCatalogItems().find((item) => item.id === id); }
