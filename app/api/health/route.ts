import { NextResponse } from "next/server";
import { count } from "drizzle-orm";
import { db } from "@/db";
import { ensureSchemaAndSeed } from "@/db/bootstrap";
import { restaurants, users } from "@/db/schema";

export async function GET() {
  const hasDatabaseUrl =
    Boolean(process.env.DATABASE_URL) &&
    !process.env.DATABASE_URL?.includes("ep-example");
  const hasGeminiKey = Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY);

  if (!hasDatabaseUrl) {
    return NextResponse.json(
      {
        ok: false,
        hasDatabaseUrl: false,
        hasGeminiKey,
        error: "DATABASE_URL is missing or placeholder.",
      },
      { status: 503 }
    );
  }

  try {
    await ensureSchemaAndSeed();
    const [restCount] = await db.select({ value: count() }).from(restaurants);
    const [userCount] = await db.select({ value: count() }).from(users);
    return NextResponse.json({
      ok: true,
      hasDatabaseUrl: true,
      hasGeminiKey,
      restaurants: restCount?.value ?? 0,
      users: userCount?.value ?? 0,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const safeDetail = msg.replace(/postgres(ql)?:\/\/\S+/gi, "[redacted]");
    return NextResponse.json(
      {
        ok: false,
        hasDatabaseUrl: true,
        hasGeminiKey,
        error: /does not exist/i.test(msg)
          ? "Database tables not pushed yet. Run `npm run db:push && npm run seed`."
          : "Database connection failed.",
        detail: safeDetail,
      },
      { status: 500 }
    );
  }
}
