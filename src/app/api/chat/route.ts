import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { runGenieAgent } from "@/lib/genie-agent";
import { handleApiError } from "@/lib/api-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ChatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(4000),
      })
    )
    .min(1),
});

/**
 * Streaming SSE endpoint powering the Genie web chat (G1: streaming replies + readable tool-call trace).
 */
export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const parsed = ChatSchema.safeParse(body);
    if (!parsed.success) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: { code: "BAD_REQUEST", message: "Provide a non-empty messages array." },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (type: string, data: unknown) => {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type, data })}\n\n`)
          );
        };

        try {
          const result = await runGenieAgent({
            user,
            messages: parsed.data.messages,
            onEvent: (evt) => send(evt.type, evt.data),
          });
          send("done", {
            reply: result.reply,
            toolCalls: result.toolCalls,
            usage: result.usage,
            latencyMs: result.latencyMs,
          });
        } catch (err) {
          send("error", {
            message:
              err instanceof Error
                ? err.message
                : "Genie encountered an error while processing your request.",
          });
        } finally {
          controller.close();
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
