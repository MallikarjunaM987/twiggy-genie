import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, issueBearerToken } from "@/lib/auth";
import { CITY_DEFAULTS, COOKIE_NAME } from "@/lib/constants";
import { normalizeAllergens, normalizeCity, normalizeDiet } from "@/lib/guardrails";
import { handleApiError } from "@/lib/api-helpers";

const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, "Password must be at least 6 characters"),
  name: z.string().min(1).max(80),
  city: z.string().optional().default("Bengaluru"),
  address: z.string().optional(),
  diet: z.string().optional().default("veg"),
  allergens: z.array(z.string()).optional().default([]),
  budget: z.coerce.number().positive().max(50000).optional().default(500),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = SignupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "BAD_REQUEST",
            message: parsed.error.issues[0]?.message ?? "Invalid signup fields.",
          },
        },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "BAD_REQUEST",
            message: "An account with this email already exists. Try logging in.",
          },
        },
        { status: 409 }
      );
    }

    const city = normalizeCity(parsed.data.city);
    const cityDefaults = CITY_DEFAULTS[city] ?? CITY_DEFAULTS.Bengaluru;

    const user = await prisma.user.create({
      data: {
        email,
        name: parsed.data.name.trim(),
        passwordHash: hashPassword(parsed.data.password),
        city,
        address: parsed.data.address?.trim() || cityDefaults.address,
        lat: cityDefaults.lat,
        lng: cityDefaults.lng,
        diet: normalizeDiet(parsed.data.diet),
        allergens: normalizeAllergens(parsed.data.allergens),
        budget: Math.round(parsed.data.budget),
      },
    });

    const token = await issueBearerToken(user.id, "web-signup");

    const res = NextResponse.json(
      {
        ok: true,
        token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          city: user.city,
          address: user.address,
          lat: user.lat,
          lng: user.lng,
          diet: user.diet,
          allergens: user.allergens,
          budget: user.budget,
        },
      },
      { status: 201 }
    );

    res.cookies.set(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });

    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
