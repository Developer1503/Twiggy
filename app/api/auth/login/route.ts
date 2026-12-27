import { NextRequest, NextResponse } from "next/server";
import { loginUser } from "@/lib/auth";
import { CommerceError } from "@/lib/commerce";
import { handleApiError } from "@/lib/http";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { email?: string; password?: string };
    if (!body.email || !body.password) {
      throw new CommerceError(
        "INVALID_INPUT",
        "Email and password are required.",
        400
      );
    }
    const result = await loginUser(body.email, body.password);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
