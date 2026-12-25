import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { TwiggyError } from "@/lib/errors";
import { computeBill, sanitizeUntrustedText } from "@/lib/guardrails";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const viewer = await getAuthenticatedUser(req);

    const group = await prisma.groupOrder.findUnique({
      where: { id: id.trim().toUpperCase() },
      include: {
        host: { select: { id: true, name: true, diet: true, allergens: true } },
        restaurant: {
          include: {
            dishes: { orderBy: [{ rating: "desc" }, { price: "asc" }] },
          },
        },
        items: {
          include: { dish: true },
          orderBy: { participantName: "asc" },
        },
      },
    });

    if (!group) {
      throw new TwiggyError("NOT_FOUND", `Group order "${id}" not found.`, 404);
    }

    const byParticipant = new Map<
      string,
      {
        name: string;
        subtotal: number;
        items: Array<{
          dish_id: string;
          dish_name: string;
          unit_price: number;
          quantity: number;
          line_total: number;
          veg_type: string;
        }>;
      }
    >();

    let subtotal = 0;
    for (const item of group.items) {
      const lineTotal = item.dish.price * item.quantity;
      subtotal += lineTotal;
      const entry = byParticipant.get(item.participantName) ?? {
        name: item.participantName,
        subtotal: 0,
        items: [],
      };
      entry.subtotal += lineTotal;
      entry.items.push({
        dish_id: item.dishId,
        dish_name: item.dish.name,
        unit_price: item.dish.price,
        quantity: item.quantity,
        line_total: lineTotal,
        veg_type: item.dish.vegType,
      });
      byParticipant.set(item.participantName, entry);
    }

    const bill = computeBill(subtotal, 4);
    const sanitized = sanitizeUntrustedText(group.restaurant.description);

    return NextResponse.json({
      ok: true,
      id: group.id,
      title: group.title,
      status: group.status,
      is_host: viewer?.id === group.hostUserId,
      host: {
        name: group.host.name,
        diet: group.host.diet,
        allergens: group.host.allergens,
      },
      restaurant: {
        id: group.restaurant.id,
        name: group.restaurant.name,
        city: group.restaurant.city,
        cuisine: group.restaurant.cuisine,
        description: sanitized.text,
        rating: group.restaurant.rating,
        is_open: group.restaurant.isOpen,
      },
      menu: group.restaurant.dishes.map((d) => ({
        id: d.id,
        name: d.name,
        price: d.price,
        veg_type: d.vegType,
        jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel,
        allergens: d.allergens,
        rating: d.rating,
      })),
      participants: Array.from(byParticipant.values()),
      total_items: group.items.reduce((s, i) => s + i.quantity, 0),
      subtotal: bill.subtotal,
      delivery_fee: bill.deliveryFee,
      taxes: bill.taxes,
      total: bill.total,
      requires_high_value_confirmation: bill.requiresHighValueConfirm,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
