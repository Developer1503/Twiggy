import { NextRequest, NextResponse } from "next/server";
import { signupUser } from "@/lib/auth";
import { handleApiError } from "@/lib/http";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = await signupUser(body);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
