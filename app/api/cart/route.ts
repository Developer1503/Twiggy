import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  addToCart,
  clearCart,
  CommerceError,
  updateCartItemQuantity,
  viewCart,
} from "@/lib/commerce";
import { handleApiError } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const cart = await viewCart(user);
    return NextResponse.json({ cart });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const body = (await req.json()) as {
      dishId?: string;
      quantity?: number;
      replaceIfDifferentRestaurant?: boolean;
    };
    if (!body.dishId) {
      throw new CommerceError("INVALID_INPUT", "dishId is required.", 400);
    }
    const cart = await addToCart(user, {
      dishId: body.dishId,
      quantity: body.quantity,
      replaceIfDifferentRestaurant: body.replaceIfDifferentRestaurant,
    });
    return NextResponse.json({ cart });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const body = (await req.json()) as { dishId?: string; quantity?: number };
    if (!body.dishId || body.quantity === undefined) {
      throw new CommerceError(
        "INVALID_INPUT",
        "dishId and quantity are required.",
        400
      );
    }
    const cart = await updateCartItemQuantity(user, body.dishId, body.quantity);
    return NextResponse.json({ cart });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const cart = await clearCart(user);
    return NextResponse.json({ cart });
  } catch (err) {
    return handleApiError(err);
  }
}
