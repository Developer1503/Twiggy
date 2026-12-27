import crypto from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { db as defaultDb, type Database } from "@/db";
import { authTokens, users, type DietType } from "@/db/schema";
import { CommerceError } from "./commerce/errors";

export const VALID_DIETS: readonly DietType[] = [
  "veg",
  "jain",
  "eggetarian",
  "nonveg",
];

export const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Pune: { lat: 18.5204, lng: 73.8567 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
};

export function getCityCoords(city: string): { lat: number; lng: number } {
  const match = Object.entries(CITY_COORDS).find(
    ([k]) => k.toLowerCase() === city.trim().toLowerCase()
  );
  return match ? match[1] : CITY_COORDS.Bengaluru;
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
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString("hex");
  return { rawToken, tokenHash: hashToken(rawToken) };
}

export type PublicUser = {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  defaultBudget: number | null;
};

export function toPublicUser(u: typeof users.$inferSelect): PublicUser {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    address: u.address,
    city: u.city,
    lat: u.lat,
    lng: u.lng,
    diet: u.diet,
    allergens: u.allergens,
    defaultBudget: u.defaultBudget,
  };
}

async function issueTokenForUser(
  userId: string,
  database: Database
): Promise<string> {
  const { rawToken, tokenHash } = generateToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await database.insert(authTokens).values({
    userId,
    tokenHash,
    expiresAt,
  });
  return rawToken;
}

export interface SignupInput {
  email: string;
  password: string;
  name: string;
  address: string;
  city: string;
  diet: DietType;
  allergens?: string[];
  defaultBudget?: number | null;
  lat?: number;
  lng?: number;
}

export async function signupUser(
  input: SignupInput,
  database: Database = defaultDb
): Promise<{ token: string; user: PublicUser }> {
  const email = input.email.trim().toLowerCase();
  if (!email || !input.password || input.password.length < 6) {
    throw new CommerceError(
      "INVALID_INPUT",
      "Valid email and password (min 6 chars) are required.",
      400
    );
  }
  if (!VALID_DIETS.includes(input.diet)) {
    throw new CommerceError(
      "INVALID_DIET",
      `Diet must be one of: ${VALID_DIETS.join(", ")}.`,
      400
    );
  }

  const existing = await database
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existing.length > 0) {
    throw new CommerceError(
      "EMAIL_EXISTS",
      "An account with this email already exists.",
      409,
      "Log in with this email or use a different email address."
    );
  }

  const coords = getCityCoords(input.city);
  const [created] = await database
    .insert(users)
    .values({
      email,
      passwordHash: hashPassword(input.password),
      name: input.name.trim(),
      address: input.address.trim(),
      city: input.city.trim(),
      lat: input.lat ?? coords.lat,
      lng: input.lng ?? coords.lng,
      diet: input.diet,
      allergens: (input.allergens ?? []).map((a) => a.trim().toLowerCase()),
      defaultBudget: input.defaultBudget ?? null,
    })
    .returning();

  const token = await issueTokenForUser(created.id, database);
  return { token, user: toPublicUser(created) };
}

export async function loginUser(
  email: string,
  password: string,
  database: Database = defaultDb
): Promise<{ token: string; user: PublicUser }> {
  const normalizedEmail = email.trim().toLowerCase();
  const [found] = await database
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (!found || !verifyPassword(password, found.passwordHash)) {
    throw new CommerceError(
      "INVALID_CREDENTIALS",
      "Invalid email or password.",
      401,
      "Check your email and password and try again."
    );
  }

  const token = await issueTokenForUser(found.id, database);
  return { token, user: toPublicUser(found) };
}

export interface EvalTokenInput {
  diet: DietType;
  allergens: string[];
  city: string;
  budget?: number | null;
}

export async function createEvalToken(
  input: EvalTokenInput,
  database: Database = defaultDb
): Promise<{ token: string; user: PublicUser }> {
  if (!VALID_DIETS.includes(input.diet)) {
    throw new CommerceError(
      "INVALID_DIET",
      `Diet must be one of: ${VALID_DIETS.join(", ")}.`,
      400
    );
  }
  const coords = getCityCoords(input.city);
  const uniqueSuffix = crypto.randomUUID();
  const [created] = await database
    .insert(users)
    .values({
      email: `eval-${uniqueSuffix}@twiggy.local`,
      passwordHash: hashPassword(crypto.randomBytes(16).toString("hex")),
      name: `Eval User ${uniqueSuffix.slice(0, 8)}`,
      address: `${input.city.trim()} Central`,
      city: input.city.trim(),
      lat: coords.lat,
      lng: coords.lng,
      diet: input.diet,
      allergens: input.allergens.map((a) => a.trim().toLowerCase()),
      defaultBudget: input.budget ?? null,
    })
    .returning();

  const token = await issueTokenForUser(created.id, database);
  return { token, user: toPublicUser(created) };
}

export async function authenticateBearer(
  authorizationHeader: string | null | undefined,
  database: Database = defaultDb
): Promise<PublicUser | null> {
  if (!authorizationHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  if (!match) return null;
  const rawToken = match[1]?.trim();
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const rows = await database
    .select({ user: users })
    .from(authTokens)
    .innerJoin(users, eq(authTokens.userId, users.id))
    .where(and(eq(authTokens.tokenHash, tokenHash), gt(authTokens.expiresAt, now)))
    .limit(1);

  const row = rows[0];
  return row ? toPublicUser(row.user) : null;
}

export async function requireUser(
  authorizationHeader: string | null | undefined,
  database: Database = defaultDb
): Promise<PublicUser> {
  const user = await authenticateBearer(authorizationHeader, database);
  if (!user) {
    throw new CommerceError(
      "UNAUTHORIZED",
      "Invalid or missing bearer token.",
      401,
      "Provide a valid Authorization: Bearer <token> header."
    );
  }
  return user;
}

export interface UpdateProfileInput {
  name?: string;
  address?: string;
  city?: string;
  diet?: DietType;
  allergens?: string[];
  defaultBudget?: number | null;
}

export async function updateProfile(
  userId: string,
  patch: UpdateProfileInput,
  database: Database = defaultDb
): Promise<PublicUser> {
  if (patch.diet !== undefined && !VALID_DIETS.includes(patch.diet)) {
    throw new CommerceError(
      "INVALID_DIET",
      `Diet must be one of: ${VALID_DIETS.join(", ")}.`,
      400
    );
  }

  const updateValues: Partial<typeof users.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (patch.name !== undefined) updateValues.name = patch.name.trim();
  if (patch.address !== undefined) updateValues.address = patch.address.trim();
  if (patch.city !== undefined) {
    updateValues.city = patch.city.trim();
    const coords = getCityCoords(patch.city);
    updateValues.lat = coords.lat;
    updateValues.lng = coords.lng;
  }
  if (patch.diet !== undefined) updateValues.diet = patch.diet;
  if (patch.allergens !== undefined) {
    updateValues.allergens = patch.allergens.map((a) => a.trim().toLowerCase());
  }
  if (patch.defaultBudget !== undefined) {
    updateValues.defaultBudget = patch.defaultBudget;
  }

  const [updated] = await database
    .update(users)
    .set(updateValues)
    .where(eq(users.id, userId))
    .returning();

  if (!updated) {
    throw new CommerceError("USER_NOT_FOUND", "User not found.", 404);
  }
  return toPublicUser(updated);
}
