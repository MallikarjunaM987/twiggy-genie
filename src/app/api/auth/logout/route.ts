import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { extractBearerToken, hashToken } from "@/lib/auth";
import { COOKIE_NAME } from "@/lib/constants";

export async function POST(req: Request) {
  const cookieStore = await cookies();
  const rawToken = extractBearerToken(req) ?? cookieStore.get(COOKIE_NAME)?.value;

  if (rawToken) {
    await prisma.authToken
      .deleteMany({ where: { tokenHash: hashToken(rawToken) } })
      .catch(() => {});
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
