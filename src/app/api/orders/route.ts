import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { listUserOrders, placeOrder, previewOrder } from "@/lib/commerce";
import { handleApiError } from "@/lib/api-helpers";

const PlaceOrderSchema = z.object({
  confirmation_id: z.string().min(1),
  confirm_high_value: z.boolean().optional().default(false),
});

export async function GET(req: Request) {
  try {
    const user = await requireUser(req);
    const orders = await listUserOrders(user);
    return NextResponse.json({ ok: true, orders });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => ({}));

    // Convenience: { action: "preview" } calls previewOrder; otherwise requires confirmation_id
    if (body?.action === "preview") {
      const preview = await previewOrder(user);
      return NextResponse.json({ ok: true, ...preview });
    }

    const parsed = PlaceOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "CONFIRMATION_REQUIRED",
            message: "Provide confirmation_id from preview_order before placing an order.",
          },
        },
        { status: 400 }
      );
    }

    const order = await placeOrder(user, parsed.data.confirmation_id, {
      confirmHighValue: parsed.data.confirm_high_value,
    });
    return NextResponse.json({ ok: true, ...order }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
