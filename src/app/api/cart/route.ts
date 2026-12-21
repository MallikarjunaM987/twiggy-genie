import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { addToCart, clearCart, viewCart } from "@/lib/commerce";
import { handleApiError } from "@/lib/api-helpers";

const CartPostSchema = z.object({
  dish_id: z.string().min(1),
  quantity: z.coerce.number().int().min(0).max(50).optional().default(1),
  mode: z.enum(["add", "set"]).optional().default("add"),
  replace_cart: z.boolean().optional().default(false),
});

export async function GET(req: Request) {
  try {
    const user = await requireUser(req);
    const cart = await viewCart(user);
    return NextResponse.json({ ok: true, ...cart });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const parsed = CartPostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "BAD_REQUEST", message: "dish_id and valid quantity are required." },
        },
        { status: 400 }
      );
    }
    const cart = await addToCart(user, {
      dishId: parsed.data.dish_id,
      quantity: parsed.data.quantity,
      mode: parsed.data.mode,
      replaceCart: parsed.data.replace_cart,
    });
    return NextResponse.json({ ok: true, ...cart });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireUser(req);
    const cart = await clearCart(user);
    return NextResponse.json({ ok: true, ...cart });
  } catch (err) {
    return handleApiError(err);
  }
}
