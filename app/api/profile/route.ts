import { NextRequest, NextResponse } from "next/server";
import { requireUser, updateProfile } from "@/lib/auth";
import { handleApiError } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    return NextResponse.json({ user });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const body = await req.json();
    const updated = await updateProfile(user.id, body);
    return NextResponse.json({ user: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
