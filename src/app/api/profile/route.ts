import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { CITY_DEFAULTS } from "@/lib/constants";
import { normalizeAllergens, normalizeCity, normalizeDiet } from "@/lib/guardrails";
import { handleApiError } from "@/lib/api-helpers";
import { getPreferenceSummary } from "@/lib/commerce";

const UpdateProfileSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  city: z.string().optional(),
  address: z.string().min(3).max(200).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.coerce.number().positive().max(50000).optional(),
});

export async function GET(req: Request) {
  try {
    const user = await requireUser(req);
    const preferences = await getPreferenceSummary(user);
    return NextResponse.json({ ok: true, user, preferences });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "BAD_REQUEST",
            message: parsed.error.issues[0]?.message ?? "Invalid profile data.",
          },
        },
        { status: 400 }
      );
    }

    const nextCity = parsed.data.city ? normalizeCity(parsed.data.city) : user.city;
    const cityChanged = nextCity !== user.city;
    const cityDefaults = CITY_DEFAULTS[nextCity] ?? CITY_DEFAULTS.Bengaluru;

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(parsed.data.name ? { name: parsed.data.name.trim() } : {}),
        city: nextCity,
        address:
          parsed.data.address?.trim() ??
          (cityChanged ? cityDefaults.address : user.address),
        lat:
          parsed.data.lat ?? (cityChanged ? cityDefaults.lat : user.lat),
        lng:
          parsed.data.lng ?? (cityChanged ? cityDefaults.lng : user.lng),
        ...(parsed.data.diet ? { diet: normalizeDiet(parsed.data.diet) } : {}),
        ...(parsed.data.allergens
          ? { allergens: normalizeAllergens(parsed.data.allergens) }
          : {}),
        ...(parsed.data.budget ? { budget: Math.round(parsed.data.budget) } : {}),
      },
      select: {
        id: true,
        email: true,
        name: true,
        city: true,
        address: true,
        lat: true,
        lng: true,
        diet: true,
        allergens: true,
        budget: true,
      },
    });

    return NextResponse.json({ ok: true, user: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
