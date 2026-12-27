import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { CommerceError, listOrders, placeOrder } from "@/lib/commerce";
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

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const body = (await req.json()) as {
      previewId?: string;
      confirmedTotal?: number;
    };
    if (!body.previewId) {
      throw new CommerceError(
        "INVALID_PREVIEW_ID",
        "previewId is required.",
        400,
        "Call POST /api/orders/preview first to get a previewId."
      );
    }
    const order = await placeOrder(user, {
      previewId: body.previewId,
      confirmedTotal: body.confirmedTotal,
    });
    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
