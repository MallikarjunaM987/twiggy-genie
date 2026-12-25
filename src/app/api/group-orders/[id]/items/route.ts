import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-helpers";
import { TwiggyError } from "@/lib/errors";
import { checkRestaurantOpen } from "@/lib/guardrails";

const AddGroupItemSchema = z.object({
  participant_name: z.string().min(1).max(40),
  dish_id: z.string().min(1),
  quantity: z.coerce.number().int().min(0).max(20),
});

/**
 * Public friend-friendly endpoint: anyone with the shared group link can add/update their items.
 * Enforces group status=OPEN, restaurant open, and dish belonging to this group's restaurant.
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const parsed = AddGroupItemSchema.safeParse(body);
    if (!parsed.success) {
      throw new TwiggyError(
        "BAD_REQUEST",
        "Enter your name, a valid dish_id, and quantity (0–20).",
        400
      );
    }

    const group = await prisma.groupOrder.findUnique({
      where: { id: id.trim().toUpperCase() },
      include: { restaurant: true },
    });
    if (!group) {
      throw new TwiggyError("NOT_FOUND", `Group order "${id}" not found.`, 404);
    }
    if (group.status !== "OPEN") {
      throw new TwiggyError("BAD_REQUEST", "This group order is already locked or ordered.", 400);
    }

    const openCheck = checkRestaurantOpen(group.restaurant);
    if (!openCheck.ok) {
      throw new TwiggyError("RESTAURANT_CLOSED", openCheck.reason!, 400);
    }

    const dishId = parsed.data.dish_id.trim().toUpperCase();
    const dish = await prisma.dish.findUnique({ where: { id: dishId } });
    if (!dish || dish.restaurantId !== group.restaurantId) {
      throw new TwiggyError(
        "BAD_REQUEST",
        `Dish "${dishId}" is not on ${group.restaurant.name}'s menu.`,
        400
      );
    }

    const participantName = parsed.data.participant_name.trim();

    if (parsed.data.quantity === 0) {
      await prisma.groupOrderItem.deleteMany({
        where: {
          groupOrderId: group.id,
          participantName,
          dishId: dish.id,
        },
      });
    } else {
      await prisma.groupOrderItem.upsert({
        where: {
          groupOrderId_participantName_dishId: {
            groupOrderId: group.id,
            participantName,
            dishId: dish.id,
          },
        },
        update: { quantity: parsed.data.quantity },
        create: {
          groupOrderId: group.id,
          participantName,
          dishId: dish.id,
          quantity: parsed.data.quantity,
        },
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
