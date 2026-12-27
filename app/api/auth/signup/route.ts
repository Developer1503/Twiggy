import { NextRequest, NextResponse } from "next/server";
import { ensureSchemaAndSeed } from "@/db/bootstrap";
import { signupUser } from "@/lib/auth";
import { handleApiError } from "@/lib/http";

export async function POST(req: NextRequest) {
  try {
    await ensureSchemaAndSeed();
    const body = await req.json();
    const result = await signupUser(body);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
