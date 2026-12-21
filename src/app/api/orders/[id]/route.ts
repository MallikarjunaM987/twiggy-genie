import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { cancelOrder, trackOrder } from "@/lib/commerce";
import { handleApiError } from "@/lib/api-helpers";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireUser(req);
    const order = await trackOrder(user, id);
    return NextResponse.json({ ok: true, ...order });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireUser(req);
    const order = await cancelOrder(user, id);
    return NextResponse.json({ ok: true, ...order });
  } catch (err) {
    return handleApiError(err);
  }
}
