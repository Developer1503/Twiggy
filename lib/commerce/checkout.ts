import { and, eq, isNull } from "drizzle-orm";
import { db as defaultDb, type Database } from "@/db";
import {
  cartItems,
  carts,
  orderItems,
  orderPreviews,
  orders,
  type CartSnapshotItem,
} from "@/db/schema";
import type { PublicUser } from "../auth";
import { viewCart } from "./cart";
import { CommerceError } from "./errors";
import {
  assertDishSafeForUser,
  computeCartHash,
  HIGH_VALUE_THRESHOLD,
  PREVIEW_TTL_MINUTES,
} from "./guardrails";
import { trackOrder, type OrderSummary } from "./orders";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface OrderPreviewResult {
  previewId: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
  };
  items: CartSnapshotItem[];
  totalAmount: number;
  deliveryAddress: string;
  estimatedMinutes: number;
  expiresAt: string;
  requiresHighValueConfirmation: boolean;
}

export async function previewOrder(
  user: PublicUser,
  database: Database = defaultDb,
  now: Date = new Date()
): Promise<OrderPreviewResult> {
  const cart = await viewCart(user, database);
  if (!cart.restaurant || cart.items.length === 0) {
    throw new CommerceError(
      "EMPTY_CART",
      "Your cart is empty.",
      400,
      "Add at least one dish to your cart before previewing an order."
    );
  }

  if (!cart.restaurant.isOpen) {
    throw new CommerceError(
      "RESTAURANT_CLOSED",
      `${cart.restaurant.name} is currently closed and cannot take orders.`,
      409,
      "Clear your cart and order from an open restaurant."
    );
  }

  for (const item of cart.items) {
    assertDishSafeForUser(user, {
      name: item.dishName,
      vegType: item.vegType,
      jainFriendly: item.jainFriendly,
      allergens: item.allergens,
    });
  }

  const snapshot: CartSnapshotItem[] = cart.items.map((i) => ({
    dishId: i.dishId,
    dishName: i.dishName,
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    prepMinutes: i.prepMinutes,
    vegType: i.vegType,
    jainFriendly: i.jainFriendly,
    allergens: i.allergens,
  }));

  const cartHash = computeCartHash({
    restaurantId: cart.restaurant.id,
    deliveryAddress: user.address,
    diet: user.diet,
    allergens: user.allergens,
    items: snapshot,
  });

  const expiresAt = new Date(
    now.getTime() + PREVIEW_TTL_MINUTES * 60 * 1000
  );

  const [created] = await database
    .insert(orderPreviews)
    .values({
      userId: user.id,
      restaurantId: cart.restaurant.id,
      cartSnapshot: snapshot,
      cartHash,
      totalAmount: cart.subtotal,
      deliveryAddress: user.address,
      expiresAt,
    })
    .returning();

  return {
    previewId: created.id,
    restaurant: {
      id: cart.restaurant.id,
      name: cart.restaurant.name,
      city: cart.restaurant.city,
    },
    items: snapshot,
    totalAmount: created.totalAmount,
    deliveryAddress: created.deliveryAddress,
    estimatedMinutes: cart.estimatedMinutes,
    expiresAt: created.expiresAt.toISOString(),
    requiresHighValueConfirmation: created.totalAmount > HIGH_VALUE_THRESHOLD,
  };
}

export async function placeOrder(
  user: PublicUser,
  input: { previewId: string; confirmedTotal?: number },
  database: Database = defaultDb,
  now: Date = new Date()
): Promise<OrderSummary> {
  if (!input.previewId || !UUID_REGEX.test(input.previewId)) {
    throw new CommerceError(
      "INVALID_PREVIEW_ID",
      "A valid previewId from preview_order is required.",
      400,
      "Call preview_order first to get a valid confirmation previewId."
    );
  }

  const orderId = await database.transaction(async (tx) => {
    const [preview] = await tx
      .select()
      .from(orderPreviews)
      .where(
        and(
          eq(orderPreviews.id, input.previewId),
          eq(orderPreviews.userId, user.id)
        )
      )
      .limit(1);

    if (!preview) {
      throw new CommerceError(
        "PREVIEW_NOT_FOUND",
        "Order preview not found for this user.",
        404,
        "Call preview_order to generate a fresh confirmation ID."
      );
    }

    if (preview.consumedAt !== null) {
      throw new CommerceError(
        "PREVIEW_ALREADY_USED",
        "This confirmation previewId has already been used.",
        409,
        "Call preview_order again if you want to place another order."
      );
    }

    if (preview.expiresAt.getTime() <= now.getTime()) {
      throw new CommerceError(
        "PREVIEW_EXPIRED",
        "This confirmation previewId has expired (5-minute limit).",
        410,
        "Call preview_order again to get a fresh confirmation ID."
      );
    }

    const currentCart = await viewCart(user, tx as unknown as Database);
    if (!currentCart.restaurant || currentCart.items.length === 0) {
      throw new CommerceError(
        "PREVIEW_STALE",
        "Your cart is now empty. Call preview_order again.",
        409,
        "Add items to your cart and call preview_order."
      );
    }

    if (!currentCart.restaurant.isOpen) {
      throw new CommerceError(
        "RESTAURANT_CLOSED",
        `${currentCart.restaurant.name} is currently closed and cannot take orders.`,
        409,
        "Clear your cart and order from an open restaurant."
      );
    }

    for (const item of currentCart.items) {
      assertDishSafeForUser(user, {
        name: item.dishName,
        vegType: item.vegType,
        jainFriendly: item.jainFriendly,
        allergens: item.allergens,
      });
    }

    const currentHash = computeCartHash({
      restaurantId: currentCart.restaurant.id,
      deliveryAddress: user.address,
      diet: user.diet,
      allergens: user.allergens,
      items: currentCart.items,
    });

    if (currentHash !== preview.cartHash) {
      throw new CommerceError(
        "PREVIEW_STALE",
        "Your cart or profile changed after this preview was created.",
        409,
        "Call preview_order again to get a new confirmation ID for the updated cart/profile."
      );
    }

    if (
      preview.totalAmount > HIGH_VALUE_THRESHOLD &&
      input.confirmedTotal !== preview.totalAmount
    ) {
      throw new CommerceError(
        "HIGH_VALUE_CONFIRMATION_REQUIRED",
        `Orders above ₹${HIGH_VALUE_THRESHOLD} require explicit confirmation of the exact total (₹${preview.totalAmount}).`,
        409,
        `Ask the user to confirm the exact total of ₹${preview.totalAmount}, then call place_order with confirmedTotal: ${preview.totalAmount}.`
      );
    }

    // Atomic single-use consumption
    const consumed = await tx
      .update(orderPreviews)
      .set({ consumedAt: now })
      .where(
        and(
          eq(orderPreviews.id, preview.id),
          isNull(orderPreviews.consumedAt)
        )
      )
      .returning({ id: orderPreviews.id });

    if (consumed.length === 0) {
      throw new CommerceError(
        "PREVIEW_ALREADY_USED",
        "This confirmation previewId has already been consumed.",
        409,
        "Call preview_order again if you want to place another order."
      );
    }

    const [createdOrder] = await tx
      .insert(orders)
      .values({
        userId: user.id,
        restaurantId: preview.restaurantId,
        previewId: preview.id,
        totalAmount: preview.totalAmount,
        deliveryAddress: preview.deliveryAddress,
        estimatedMinutes: currentCart.estimatedMinutes,
        placedAt: now,
      })
      .returning();

    await tx.insert(orderItems).values(
      preview.cartSnapshot.map((item) => ({
        orderId: createdOrder.id,
        dishId: item.dishId,
        dishName: item.dishName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      }))
    );

    if (currentCart.cartId) {
      await tx
        .delete(cartItems)
        .where(eq(cartItems.cartId, currentCart.cartId));
      await tx
        .update(carts)
        .set({ restaurantId: null, updatedAt: now })
        .where(eq(carts.id, currentCart.cartId));
    }

    return createdOrder.id;
  });

  return trackOrder(user.id, orderId, database, now);
}
