import { NextResponse } from "next/server";
import { TwiggyError } from "@/lib/errors";

export function handleApiError(err: unknown) {
  if (err instanceof TwiggyError) {
    return NextResponse.json(err.toJSON(), { status: err.status });
  }
  console.error("[API Error]", err);
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred.",
      },
    },
    { status: 500 }
  );
}
