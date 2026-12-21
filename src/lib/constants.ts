export const DIET_VALUES = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIET_VALUES)[number];

export const ALLERGEN_VALUES = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
] as const;
export type Allergen = (typeof ALLERGEN_VALUES)[number];

export const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
] as const;
export type City = (typeof CITIES)[number];

// City center coordinates computed from the dataset's 20 restaurants per city
export const CITY_DEFAULTS: Record<string, { lat: number; lng: number; address: string }> = {
  Bengaluru: { lat: 12.96801, lng: 77.5871, address: "MG Road, Bengaluru" },
  Mumbai: { lat: 19.05897, lng: 72.87822, address: "Bandra West, Mumbai" },
  Delhi: { lat: 28.62248, lng: 77.21457, address: "Connaught Place, Delhi" },
  Hyderabad: { lat: 17.38923, lng: 78.48036, address: "Banjara Hills, Hyderabad" },
  Pune: { lat: 18.51159, lng: 73.87447, address: "Koregaon Park, Pune" },
  Chennai: { lat: 13.06893, lng: 80.27467, address: "T. Nagar, Chennai" },
};

export const CUISINES = [
  "South Indian",
  "Chinese",
  "Biryani",
  "Street Food",
  "Healthy",
  "Desserts",
  "North Indian",
  "Seafood",
] as const;

export const ORDER_LIFECYCLE = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;
export type OrderStatus = (typeof ORDER_LIFECYCLE)[number] | "CANCELLED";

export const ORDER_STAGE_NOTES: Record<string, string> = {
  PLACED: "Order received by Twiggy.",
  ACCEPTED: "Restaurant confirmed and accepted your order.",
  PREPARING: "Chef is freshly preparing your dishes.",
  OUT_FOR_DELIVERY: "Delivery partner picked up your order and is on the way.",
  DELIVERED: "Order delivered. Enjoy your meal!",
  CANCELLED: "Order cancelled by user.",
};

// Guardrail constants (enforced in code, never solely in prompts)
export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const DELIVERY_SPEED_KMH = 20;
export const DELIVERY_DISPATCH_BUFFER_MIN = 3;
export const TAX_RATE = 0.05; // 5% GST
export const BASE_DELIVERY_FEE = 25;
export const PER_KM_DELIVERY_FEE = 6;
export const FREE_DELIVERY_SUBTOTAL = 499;

export const COOKIE_NAME = "twiggy_token";

export function getOrderStageSeconds(): number {
  const parsed = Number(process.env.ORDER_STAGE_SECONDS ?? "15");
  return Number.isFinite(parsed) && parsed >= 3 ? parsed : 15;
}
