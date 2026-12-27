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
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
        recovery: "Please try again later.",
      },
    },
    { status: 500 }
  );
}
