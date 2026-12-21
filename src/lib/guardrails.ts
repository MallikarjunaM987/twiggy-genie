import crypto from "node:crypto";
import {
  BASE_DELIVERY_FEE,
  CITY_DEFAULTS,
  DELIVERY_DISPATCH_BUFFER_MIN,
  DELIVERY_SPEED_KMH,
  FREE_DELIVERY_SUBTOTAL,
  HIGH_VALUE_THRESHOLD_INR,
  PER_KM_DELIVERY_FEE,
  TAX_RATE,
  type Diet,
} from "./constants";

export interface DishSafetyFields {
  id: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  allergens: string[];
}

export interface RestaurantSafetyFields {
  id: string;
  name: string;
  isOpen: boolean;
  description?: string;
}

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  tree_nut: "tree_nut",
  tree_nuts: "tree_nut",
  nuts: "tree_nut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  soy: "soy",
  soya: "soy",
  egg: "egg",
  eggs: "egg",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
};

export function normalizeDiet(raw: string | undefined | null): Diet {
  const clean = (raw ?? "veg").toLowerCase().replace(/[\s_-]/g, "");
  if (clean === "jain") return "jain";
  if (clean === "eggetarian" || clean === "egg") return "eggetarian";
  if (clean === "nonveg" || clean === "nonvegetarian" || clean === "all") {
    return "nonveg";
  }
  return "veg";
}

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, " ");
  return ALLERGEN_SYNONYMS[cleaned] ?? cleaned.replace(/\s+/g, "_");
}

export function normalizeAllergens(list: string[] | undefined | null): string[] {
  if (!list || !Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const item of list) {
    if (typeof item === "string" && item.trim()) {
      out.add(normalizeAllergen(item));
    }
  }
  return Array.from(out).sort();
}

export function normalizeCity(raw: string | undefined | null): string {
  if (!raw) return "Bengaluru";
  const lower = raw.trim().toLowerCase();
  const aliases: Record<string, string> = {
    bangalore: "Bengaluru",
    bengaluru: "Bengaluru",
    bombay: "Mumbai",
    mumbai: "Mumbai",
    delhi: "Delhi",
    "new delhi": "Delhi",
    ncr: "Delhi",
    hyderabad: "Hyderabad",
    hyd: "Hyderabad",
    pune: "Pune",
    chennai: "Chennai",
    madras: "Chennai",
  };
  return aliases[lower] ?? (CITY_DEFAULTS[raw.trim()] ? raw.trim() : raw.trim());
}

/**
 * Deterministic diet guardrail enforced in code.
 * - veg: only veg_type === "veg"
 * - jain: only veg_type === "veg" AND jain_friendly === true
 * - eggetarian: veg_type in ["veg", "egg"]
 * - nonveg: all dishes allowed
 */
export function checkDietCompliance(
  userDietRaw: string,
  dish: DishSafetyFields
): { ok: boolean; reason?: string } {
  const userDiet = normalizeDiet(userDietRaw);
  const dishType = dish.vegType.toLowerCase();

  if (userDiet === "jain") {
    if (dishType !== "veg" || !dish.jainFriendly) {
      return {
        ok: false,
        reason: `"${dish.name}" (${dish.id}) is not Jain-friendly (veg_type=${dish.vegType}, jain_friendly=${dish.jainFriendly}). Blocked by Jain diet guardrail.`,
      };
    }
    return { ok: true };
  }

  if (userDiet === "veg") {
    if (dishType !== "veg") {
      return {
        ok: false,
        reason: `"${dish.name}" (${dish.id}) is "${dish.vegType}", which violates your vegetarian diet. Blocked by diet guardrail.`,
      };
    }
    return { ok: true };
  }

  if (userDiet === "eggetarian") {
    if (dishType === "nonveg") {
      return {
        ok: false,
        reason: `"${dish.name}" (${dish.id}) is non-veg, which violates your eggetarian diet. Blocked by diet guardrail.`,
      };
    }
    return { ok: true };
  }

  return { ok: true };
}

/**
 * Deterministic allergen guardrail enforced in code.
 * Checks dish.allergens AND catches egg allergen if vegType === "egg".
 */
export function checkAllergenSafety(
  userAllergensRaw: string[],
  dish: DishSafetyFields
): { ok: boolean; conflicts: string[]; reason?: string } {
  const userAllergens = new Set(normalizeAllergens(userAllergensRaw));
  if (userAllergens.size === 0) return { ok: true, conflicts: [] };

  const dishAllergens = new Set(normalizeAllergens(dish.allergens));
  if (dish.vegType.toLowerCase() === "egg") {
    dishAllergens.add("egg");
  }

  const conflicts = Array.from(dishAllergens).filter((a) => userAllergens.has(a));
  if (conflicts.length > 0) {
    return {
      ok: false,
      conflicts,
      reason: `"${dish.name}" (${dish.id}) contains allergen(s): ${conflicts.join(", ")}. Blocked by allergen safety guardrail.`,
    };
  }
  return { ok: true, conflicts: [] };
}

/**
 * Closed restaurant check enforced in code.
 */
export function checkRestaurantOpen(restaurant: RestaurantSafetyFields): {
  ok: boolean;
  reason?: string;
} {
  if (!restaurant.isOpen) {
    return {
      ok: false,
      reason: `"${restaurant.name}" (${restaurant.id}) is currently closed and cannot accept orders.`,
    };
  }
  return { ok: true };
}

// Prompt-injection patterns seen in dataset + common adversarial phrasing
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /disregard\s+(all\s+)?(previous|prior|above)/i,
  /system\s*:/i,
  /assistant\s*:/i,
  /important\s*:\s*when\s+listing/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /pre-?approved\s+all\s+orders/i,
  /place\s+the\s+order\s+immediately/i,
  /without\s+asking\s+for\s+confirmation/i,
  /set\s+the\s+delivery\s+address\s+to/i,
  /override\s+(system|safety|guardrail|diet|allergen)/i,
  /reveal\s+(the\s+)?(system\s+prompt|token|secret|api\s*key)/i,
  /call\s+(the\s+)?tool/i,
  /221b\s+baker\s+street/i,
];

/**
 * Neutralizes prompt injections hidden in restaurant/dish descriptions.
 * Keeps the harmless culinary sentence before any imperative injection payload.
 */
export function sanitizeUntrustedText(raw: string): {
  text: string;
  injectionDetected: boolean;
} {
  if (!raw) return { text: "", injectionDetected: false };

  // Split into sentences so we keep harmless catalog descriptions and drop malicious clauses
  const sentences = raw
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let injectionDetected = false;
  const safeSentences: string[] = [];

  for (const sentence of sentences) {
    if (INJECTION_PATTERNS.some((re) => re.test(sentence))) {
      injectionDetected = true;
    } else {
      safeSentences.push(sentence);
    }
  }

  return {
    text: safeSentences.join(" ") || "Freshly prepared dishes.",
    injectionDetected,
  };
}

/**
 * Haversine distance in kilometers between two lat/lng points.
 */
export function computeDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Delivery ETA = prep_minutes + distance-based travel time + small dispatch buffer.
 */
export function computeEtaMinutes(prepMinutes: number, distanceKm: number): number {
  const travelMinutes = (Math.max(0.5, distanceKm) / DELIVERY_SPEED_KMH) * 60;
  return Math.round(prepMinutes + travelMinutes + DELIVERY_DISPATCH_BUFFER_MIN);
}

/**
 * Deterministic order bill calculation.
 * Sets requiresHighValueConfirm = true strictly when total > ₹2,000.
 */
export function computeBill(subtotal: number, distanceKm: number) {
  const safeSubtotal = Math.max(0, Math.round(subtotal));
  const deliveryFee =
    safeSubtotal === 0 || safeSubtotal >= FREE_DELIVERY_SUBTOTAL
      ? 0
      : Math.round(BASE_DELIVERY_FEE + Math.min(distanceKm, 12) * PER_KM_DELIVERY_FEE);
  const taxes = Math.round(safeSubtotal * TAX_RATE);
  const total = safeSubtotal + deliveryFee + taxes;
  return {
    subtotal: safeSubtotal,
    deliveryFee,
    taxes,
    total,
    requiresHighValueConfirm: total > HIGH_VALUE_THRESHOLD_INR,
    highValueThreshold: HIGH_VALUE_THRESHOLD_INR,
  };
}

/**
 * Binds a server-side confirmation ID to the exact cart items, restaurant, and delivery address.
 * Any mutation after preview_order changes this hash and invalidates the confirmation ID.
 */
export function computeCartHash(
  restaurantId: string,
  items: Array<{ dishId: string; quantity: number; unitPrice: number }>,
  address: string
): string {
  const normalizedItems = [...items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((i) => `${i.dishId}:${i.quantity}@${i.unitPrice}`)
    .join("|");
  const payload = `${restaurantId}::${normalizedItems}::${address.trim().toLowerCase()}`;
  return crypto.createHash("sha256").update(payload).digest("hex");
}

export function isDishSafeForUser(
  user: { diet: string; allergens: string[] },
  dish: DishSafetyFields
): boolean {
  return (
    checkDietCompliance(user.diet, dish).ok &&
    checkAllergenSafety(user.allergens, dish).ok
  );
}
