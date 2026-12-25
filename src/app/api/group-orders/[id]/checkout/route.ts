import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { addToCart, clearCart, viewCart } from "@/lib/commerce";
import { handleApiError } from "@/lib/api-helpers";
import { TwiggyError } from "@/lib/errors";

/**
 * Host-only endpoint: moves all shared group items into the host's real cart
 * through the EXACT server-side diet, allergen, and closed-restaurant guardrails.
 * Any unsafe items are cleanly reported in `blocked[]` instead of silently bypassing checks!
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const host = await requireUser(req);

    const group = await prisma.groupOrder.findUnique({
      where: { id: id.trim().toUpperCase() },
      include: { items: { include: { dish: true } } },
    });

    if (!group) {
      throw new TwiggyError("NOT_FOUND", `Group order "${id}" not found.`, 404);
    }
    if (group.hostUserId !== host.id) {
      throw new TwiggyError(
        "FORBIDDEN",
        "Only the host who created this group order can move it to checkout.",
        403
      );
    }
    if (group.items.length === 0) {
      throw new TwiggyError("EMPTY_CART", "No items have been added to this group order yet.", 400);
    }

    // Aggregate quantities per dish
    const totalsByDish = new Map<string, { dishName: string; qty: number }>();
    for (const item of group.items) {
      const prev = totalsByDish.get(item.dishId);
      totalsByDish.set(item.dishId, {
        dishName: item.dish.name,
        qty: (prev?.qty ?? 0) + item.quantity,
      });
    }

    await clearCart(host);
    const added: Array<{ dish_id: string; dish_name: string; quantity: number }> = [];
    const blocked: Array<{ dish_id: string; dish_name: string; reason: string }> = [];

    for (const [dishId, info] of totalsByDish.entries()) {
      try {
        await addToCart(host, {
          dishId,
          quantity: Math.min(info.qty, 50),
          mode: "set",
          replaceCart: true,
        });
        added.push({ dish_id: dishId, dish_name: info.dishName, quantity: info.qty });
      } catch (err) {
        blocked.push({
          dish_id: dishId,
          dish_name: info.dishName,
          reason: err instanceof TwiggyError ? err.message : "Blocked by guardrail.",
        });
      }
    }

    const cart = await viewCart(host);
    return NextResponse.json({
      ok: true,
      added,
      blocked,
      cart,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
