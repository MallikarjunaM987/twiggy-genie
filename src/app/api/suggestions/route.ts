import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { getContextualSuggestions } from "@/lib/weather";
import { getPreferenceSummary } from "@/lib/commerce";

export async function GET(req: Request) {
  const user = await getAuthenticatedUser(req);
  const { searchParams } = new URL(req.url);
  const city = searchParams.get("city") ?? user?.city ?? "Bengaluru";

  const [contextual, preferences] = await Promise.all([
    getContextualSuggestions(city),
    user ? getPreferenceSummary(user) : Promise.resolve(null),
  ]);

  return NextResponse.json({
    ok: true,
    contextual,
    preferences,
  });
}
