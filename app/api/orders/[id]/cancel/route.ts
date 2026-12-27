import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { cancelOrder } from "@/lib/commerce";
import { handleApiError } from "@/lib/http";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const { id } = await context.params;
    const order = await cancelOrder(user.id, id);
    return NextResponse.json({ order });
  } catch (err) {
    return handleApiError(err);
  }
}
