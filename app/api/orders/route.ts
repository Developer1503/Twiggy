import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { listOrders } from "@/lib/commerce";
import { handleApiError } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const orders = await listOrders(user.id);
    return NextResponse.json({ orders });
  } catch (err) {
    return handleApiError(err);
  }
}
