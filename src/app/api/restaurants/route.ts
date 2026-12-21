import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { CITY_DEFAULTS } from "@/lib/constants";
import { searchRestaurants } from "@/lib/commerce";
import { handleApiError } from "@/lib/api-helpers";

export async function GET(req: Request) {
  try {
    // Allow browsing with default guest profile if unauthenticated, or full personalized profile if signed in
    const authUser = await getAuthenticatedUser(req);
    const { searchParams } = new URL(req.url);
    const cityParam = searchParams.get("city") ?? authUser?.city ?? "Bengaluru";
    const defaults = CITY_DEFAULTS[cityParam] ?? CITY_DEFAULTS.Bengaluru;

    const effectiveUser = authUser ?? {
      id: "guest",
      email: "guest@twiggy.local",
      name: "Guest",
      isEvalUser: false,
      city: cityParam,
      address: defaults.address,
      lat: defaults.lat,
      lng: defaults.lng,
      diet: searchParams.get("diet") ?? "nonveg",
      allergens: [],
      budget: 1000,
    };

    const result = await searchRestaurants(effectiveUser, {
      query: searchParams.get("query") ?? undefined,
      cuisine: searchParams.get("cuisine") ?? undefined,
      city: searchParams.get("city") ?? undefined,
      vegOnly: searchParams.get("veg_only") === "true",
      jainOnly: searchParams.get("jain_only") === "true",
      openOnly: searchParams.get("open_only") === "true",
      maxPrice: searchParams.get("max_price")
        ? Number(searchParams.get("max_price"))
        : undefined,
      minRating: searchParams.get("min_rating")
        ? Number(searchParams.get("min_rating"))
        : undefined,
      maxEtaMinutes: searchParams.get("max_eta")
        ? Number(searchParams.get("max_eta"))
        : undefined,
      minSpice: searchParams.get("min_spice")
        ? Number(searchParams.get("min_spice"))
        : undefined,
      maxSpice: searchParams.get("max_spice")
        ? Number(searchParams.get("max_spice"))
        : undefined,
      excludeAllergens: searchParams.get("exclude_allergens")
        ? searchParams.get("exclude_allergens")!.split(",")
        : undefined,
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : 20,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
