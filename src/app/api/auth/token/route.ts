import { NextResponse } from "next/server";
import { issueBearerToken, requireUser } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";

/**
 * Issues a personal Bearer token for the currently logged-in user
 * so they can connect Cursor, Claude Desktop, or MCP Inspector directly to /mcp.
 */
export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const token = await issueBearerToken(user.id, "mcp-client");
    return NextResponse.json(
      {
        ok: true,
        token,
        mcp_url: "/mcp",
        note: "Treat this token like a password. Only paste it into trusted MCP clients.",
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
