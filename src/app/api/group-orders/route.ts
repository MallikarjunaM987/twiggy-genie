import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { TwiggyError } from "@/lib/errors";
import { checkRestaurantOpen } from "@/lib/guardrails";

const CreateGroupSchema = z.object({
  restaurant_id: z.string().min(1),
  title: z.string().min(1).max(60).optional(),
  import_cart: z.boolean().optional().default(true),
});

export async function GET(req: Request) {
  try {
    const user = await requireUser(req);
    const groups = await prisma.groupOrder.findMany({
      where: { hostUserId: user.id },
      include: {
        restaurant: { select: { id: true, name: true, city: true, cuisine: true, isOpen: true } },
        items: { select: { quantity: true, participantName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 15,
    });
    return NextResponse.json({
      ok: true,
      groups: groups.map((g) => ({
        id: g.id,
        title: g.title,
        status: g.status,
        restaurant: g.restaurant,
        participants: new Set(g.items.map((i) => i.participantName)).size,
        item_count: g.items.reduce((s, i) => s + i.quantity, 0),
        created_at: g.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const parsed = CreateGroupSchema.safeParse(body);
    if (!parsed.success) {
      throw new TwiggyError("BAD_REQUEST", "Provide a valid restaurant_id.", 400);
    }

    const restaurant = await prisma.restaurant.findUnique({
      where: { id: parsed.data.restaurant_id.trim().toUpperCase() },
    });
    if (!restaurant) {
      throw new TwiggyError("NOT_FOUND", "Restaurant not found.", 404);
    }
    const openCheck = checkRestaurantOpen(restaurant);
    if (!openCheck.ok) {
      throw new TwiggyError("RESTAURANT_CLOSED", openCheck.reason!, 400);
    }

    const code = `GRP-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const hostFirstName = user.name.split(" ")[0] || "Host";

    const group = await prisma.groupOrder.create({
      data: {
        id: code,
        hostUserId: user.id,
        restaurantId: restaurant.id,
        title: parsed.data.title?.trim() || `${hostFirstName}'s Group Order`,
      },
    });

    // Optionally seed with host's existing cart items from the same restaurant
    if (parsed.data.import_cart) {
      const cart = await prisma.cart.findUnique({
        where: { userId: user.id },
        include: { items: true },
      });
      if (cart && cart.restaurantId === restaurant.id && cart.items.length > 0) {
        await prisma.groupOrderItem.createMany({
          data: cart.items.map((i) => ({
            groupOrderId: group.id,
            participantName: `${hostFirstName} (Host)`,
            dishId: i.dishId,
            quantity: i.quantity,
          })),
          skipDuplicates: true,
        });
      }
    }

    return NextResponse.json(
      {
        ok: true,
        id: group.id,
        share_path: `/group/${group.id}`,
        restaurant: { id: restaurant.id, name: restaurant.name },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
