import { NextResponse } from "next/server";
import { CommerceError } from "./commerce/errors";

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof CommerceError) {
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          recovery: err.recovery,
        },
      },
      { status: err.statusCode }
    );
  }

  console.error("Unhandled API error:", err);

  const rawMsg = err instanceof Error ? err.message : String(err);
  let message = "An unexpected error occurred.";
  let recovery = "Check server logs and try again.";

  if (/DATABASE_URL/i.test(rawMsg)) {
    message = "Database is not configured (missing DATABASE_URL).";
    recovery = "Set DATABASE_URL in Vercel Environment Variables and redeploy.";
  } else if (/does not exist/i.test(rawMsg) || /relation .* does not exist/i.test(rawMsg)) {
    message = "Database tables are missing.";
    recovery = "Run `npm run db:push` and `npm run seed` against your Neon database.";
  }

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message,
        recovery,
      },
    },
    { status: 500 }
  );
}
