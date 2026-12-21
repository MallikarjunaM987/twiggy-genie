import { requireUser } from "@/lib/auth";
import { trackOrder } from "@/lib/commerce";
import { handleApiError } from "@/lib/api-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * G3: Live order tracking pushed over Server-Sent Events (SSE).
 * Safely polls the DB-backed lifecycle simulator every 3s until DELIVERED/CANCELLED.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireUser(req);
    // Verify ownership immediately before opening stream
    const initial = await trackOrder(user, id);

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let lastStatus = "";
        let lastTimelineLen = -1;
        let ticks = 0;

        const send = (payload: unknown) => {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
          );
        };

        try {
          send(initial);
          lastStatus = initial.status;
          lastTimelineLen = initial.timeline.length;

          if (lastStatus === "DELIVERED" || lastStatus === "CANCELLED") {
            controller.close();
            return;
          }

          while (ticks < 40 && !req.signal.aborted) {
            await new Promise((r) => setTimeout(r, 3000));
            ticks++;
            const updated = await trackOrder(user, id);
            if (
              updated.status !== lastStatus ||
              updated.timeline.length !== lastTimelineLen
            ) {
              lastStatus = updated.status;
              lastTimelineLen = updated.timeline.length;
              send(updated);
            }
            if (
              updated.status === "DELIVERED" ||
              updated.status === "CANCELLED"
            ) {
              break;
            }
          }
        } catch {
          // Stream closed or client aborted
        } finally {
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
