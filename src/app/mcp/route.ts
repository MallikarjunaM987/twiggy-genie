import { NextResponse } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { requireBearerUser } from "@/lib/auth";
import { createTwiggyMcpServer } from "@/lib/mcp-server";
import { TwiggyError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, Mcp-Session-Id, Last-Event-ID, MCP-Protocol-Version",
    "Access-Control-Expose-Headers": "Mcp-Session-Id",
  };
}

function jsonRpcAuthError(message: string, status = 401) {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      error: { code: -32001, message },
      id: null,
    },
    {
      status,
      headers: {
        ...corsHeaders(),
        "WWW-Authenticate": 'Bearer realm="twiggy-mcp"',
      },
    }
  );
}

/**
 * Stateless Remote Streamable HTTP MCP Endpoint at /mcp.
 * Every request is authenticated with Authorization: Bearer <token>,
 * creating a fresh user-scoped McpServer backed by Postgres.
 * Works cleanly with Claude Desktop, Cursor, MCP Inspector, and Vercel serverless.
 */
async function handleMcpRequest(req: Request): Promise<Response> {
  try {
    const { user } = await requireBearerUser(req);
    const server = createTwiggyMcpServer(user);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined, // Stateless mode — ideal for serverless & strict isolation
      enableJsonResponse: true,
    });

    await server.connect(transport);
    const response = await transport.handleRequest(req);

    // Attach CORS headers to the MCP transport response
    const headers = new Headers(response.headers);
    for (const [k, v] of Object.entries(corsHeaders())) {
      headers.set(k, v);
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (err) {
    if (err instanceof TwiggyError && err.status === 401) {
      return jsonRpcAuthError(err.message, 401);
    }
    console.error("[MCP Error]", err);
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : "Internal MCP server error",
        },
        id: null,
      },
      { status: 500, headers: corsHeaders() }
    );
  }
}

export async function POST(req: Request) {
  return handleMcpRequest(req);
}

export async function GET(req: Request) {
  return handleMcpRequest(req);
}

export async function DELETE(req: Request) {
  return handleMcpRequest(req);
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}
