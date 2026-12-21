import crypto from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "./prisma";
import { CITY_DEFAULTS, COOKIE_NAME } from "./constants";
import { TwiggyError } from "./errors";
import { normalizeAllergens, normalizeCity, normalizeDiet } from "./guardrails";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  isEvalUser: boolean;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens: string[];
  budget: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function issueBearerToken(userId: string, label = "session"): Promise<string> {
  const rawToken = `twg_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = hashToken(rawToken);
  await prisma.authToken.create({
    data: {
      tokenHash,
      userId,
      label,
    },
  });
  return rawToken;
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.get("authorization") ?? req.headers.get("Authorization");
  if (!auth) return null;
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function getUserByToken(rawToken: string | null | undefined): Promise<AuthUser | null> {
  if (!rawToken) return null;
  const record = await prisma.authToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: { user: true },
  });
  if (!record) return null;
  if (record.expiresAt && record.expiresAt.getTime() < Date.now()) return null;

  const u = record.user;
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    isEvalUser: u.isEvalUser,
    city: u.city,
    address: u.address,
    lat: u.lat,
    lng: u.lng,
    diet: u.diet,
    allergens: u.allergens,
    budget: u.budget,
  };
}

/**
 * Authenticates via Authorization Bearer header first, then session cookie.
 */
export async function getAuthenticatedUser(req: Request): Promise<AuthUser | null> {
  const bearer = extractBearerToken(req);
  if (bearer) {
    return getUserByToken(bearer);
  }
  const cookieStore = await cookies();
  const cookieToken = cookieStore.get(COOKIE_NAME)?.value;
  if (cookieToken) {
    return getUserByToken(cookieToken);
  }
  return null;
}

export async function requireUser(req: Request): Promise<AuthUser> {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    throw new TwiggyError(
      "UNAUTHORIZED",
      "Authentication required. Provide a valid Bearer token or log in.",
      401
    );
  }
  return user;
}

export async function requireBearerUser(req: Request): Promise<{ user: AuthUser; token: string }> {
  const token = extractBearerToken(req);
  if (!token) {
    throw new TwiggyError(
      "UNAUTHORIZED",
      "Missing Authorization: Bearer <token> header. Generate a test token via POST /api/eval/token.",
      401
    );
  }
  const user = await getUserByToken(token);
  if (!user) {
    throw new TwiggyError(
      "UNAUTHORIZED",
      "Invalid or expired Bearer token.",
      401
    );
  }
  return { user, token };
}

/**
 * Creates a fresh isolated user for automated evaluation (POST /api/eval/token).
 */
export async function createEvalUser(profile: {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
  address?: string;
  lat?: number;
  lng?: number;
  name?: string;
}): Promise<{ user: AuthUser; token: string }> {
  const city = normalizeCity(profile.city);
  const cityCenter = CITY_DEFAULTS[city] ?? CITY_DEFAULTS.Bengaluru;
  const diet = normalizeDiet(profile.diet);
  const allergens = normalizeAllergens(profile.allergens);
  const budget =
    typeof profile.budget === "number" && Number.isFinite(profile.budget) && profile.budget > 0
      ? Math.round(profile.budget)
      : 500;

  const uniqueId = crypto.randomBytes(6).toString("hex");
  const created = await prisma.user.create({
    data: {
      email: `eval-${uniqueId}@eval.twiggy.local`,
      name: profile.name?.trim() || `Eval User (${diet})`,
      passwordHash: hashPassword(crypto.randomBytes(16).toString("hex")),
      isEvalUser: true,
      city,
      address: profile.address?.trim() || cityCenter.address,
      lat: typeof profile.lat === "number" ? profile.lat : cityCenter.lat,
      lng: typeof profile.lng === "number" ? profile.lng : cityCenter.lng,
      diet,
      allergens,
      budget,
    },
  });

  const token = await issueBearerToken(created.id, "eval");
  return {
    user: {
      id: created.id,
      email: created.email,
      name: created.name,
      isEvalUser: created.isEvalUser,
      city: created.city,
      address: created.address,
      lat: created.lat,
      lng: created.lng,
      diet: created.diet,
      allergens: created.allergens,
      budget: created.budget,
    },
    token,
  };
}
