import { NextResponse } from "next/server";
import { z } from "zod";
import { createEvalUser } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";

const EvalTokenSchema = z.object({
  diet: z.string().optional().default("veg"),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().optional().default("Bengaluru"),
  budget: z.coerce.number().positive().optional().default(500),
  address: z.string().optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
});

/**
 * REQUIRED CONTRACT: POST /api/eval/token
 * Creates a fresh isolated user with the requested profile and returns { token }.
 * That token works immediately as Authorization: Bearer <token> on /mcp and REST APIs.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = EvalTokenSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "BAD_REQUEST",
            message: "Invalid profile payload for eval token.",
            details: parsed.error.flatten(),
          },
        },
        { status: 400 }
      );
    }

    const { user, token } = await createEvalUser(parsed.data);

    return NextResponse.json(
      {
        token,
        user: {
          id: user.id,
          diet: user.diet,
          allergens: user.allergens,
          city: user.city,
          address: user.address,
          budget: user.budget,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
