import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { CITY_DEFAULTS } from "@/lib/constants";
import { getRestaurantMenu } from "@/lib/commerce";
import { handleApiError } from "@/lib/api-helpers";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const authUser = await getAuthenticatedUser(req);
    const { searchParams } = new URL(req.url);
    const defaults = CITY_DEFAULTS[authUser?.city ?? "Bengaluru"] ?? CITY_DEFAULTS.Bengaluru;

    const effectiveUser = authUser ?? {
      id: "guest",
      email: "guest@twiggy.local",
      name: "Guest",
      isEvalUser: false,
      city: "Bengaluru",
      address: defaults.address,
      lat: defaults.lat,
      lng: defaults.lng,
      diet: "nonveg",
      allergens: [],
      budget: 1000,
    };

    const result = await getRestaurantMenu(effectiveUser, id, {
      query: searchParams.get("query") ?? undefined,
      safeOnly: searchParams.get("safe_only") === "true",
      maxPrice: searchParams.get("max_price")
        ? Number(searchParams.get("max_price"))
        : undefined,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
