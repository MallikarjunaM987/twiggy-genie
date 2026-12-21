import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const [restaurants, dishes] = await Promise.all([
      prisma.restaurant.count(),
      prisma.dish.count(),
    ]);
    return NextResponse.json({
      ok: true,
      service: "twiggy-genie",
      database: "connected",
      counts: { restaurants, dishes },
      mcp_endpoint: "/mcp",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[Health Check Error]", err);
    return NextResponse.json(
      { ok: false, database: "error", message: "Database unreachable" },
      { status: 500 }
    );
  }
}
