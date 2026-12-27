import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { previewOrder } from "@/lib/commerce";
import { handleApiError } from "@/lib/http";

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const preview = await previewOrder(user);
    return NextResponse.json({ preview });
  } catch (err) {
    return handleApiError(err);
  }
}
