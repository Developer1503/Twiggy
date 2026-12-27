import { and, desc, eq } from "drizzle-orm";
import { db as defaultDb, type Database } from "@/db";
import { orderItems, orders, restaurants } from "@/db/schema";
import { CommerceError } from "./errors";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export function deriveOrderStatus(
  placedAt: Date,
  cancelledAt: Date | null,
  now: Date = new Date()
): OrderStatus {
  if (cancelledAt) return "CANCELLED";
  const elapsedMinutes = Math.max(
    0,
    (now.getTime() - placedAt.getTime()) / 60_000
  );
  if (elapsedMinutes < 1) return "PLACED";
  if (elapsedMinutes < 3) return "ACCEPTED";
  if (elapsedMinutes < 12) return "PREPARING";
  if (elapsedMinutes < 25) return "OUT_FOR_DELIVERY";
  return "DELIVERED";
}

export interface OrderSummary {
  id: string;
  restaurantId: string;
  restaurantName: string;
  status: OrderStatus;
  totalAmount: number;
  deliveryAddress: string;
  estimatedMinutes: number;
  placedAt: string;
  cancelledAt: string | null;
  items: {
    dishId: string;
    dishName: string;
    quantity: number;
    unitPrice: number;
  }[];
}

export async function trackOrder(
  userId: string,
  orderId: string,
  database: Database = defaultDb,
  now: Date = new Date()
): Promise<OrderSummary> {
  const [order] = await database
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!order) {
    throw new CommerceError(
      "ORDER_NOT_FOUND",
      `Order ${orderId} not found.`,
      404,
      "Check the order ID and ensure it belongs to your account."
    );
  }

  const [rest] = await database
    .select({ name: restaurants.name })
    .from(restaurants)
    .where(eq(restaurants.id, order.restaurantId))
    .limit(1);

  const items = await database
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));

  return {
    id: order.id,
    restaurantId: order.restaurantId,
    restaurantName: rest?.name ?? order.restaurantId,
    status: deriveOrderStatus(order.placedAt, order.cancelledAt, now),
    totalAmount: order.totalAmount,
    deliveryAddress: order.deliveryAddress,
    estimatedMinutes: order.estimatedMinutes,
    placedAt: order.placedAt.toISOString(),
    cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
    items: items.map((i) => ({
      dishId: i.dishId,
      dishName: i.dishName,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    })),
  };
}

export async function listOrders(
  userId: string,
  database: Database = defaultDb,
  now: Date = new Date()
): Promise<OrderSummary[]> {
  const userOrders = await database
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt));

  const results: OrderSummary[] = [];
  for (const o of userOrders) {
    results.push(await trackOrder(userId, o.id, database, now));
  }
  return results;
}

export async function cancelOrder(
  userId: string,
  orderId: string,
  database: Database = defaultDb,
  now: Date = new Date()
): Promise<OrderSummary> {
  const [order] = await database
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  if (!order) {
    throw new CommerceError(
      "ORDER_NOT_FOUND",
      `Order ${orderId} not found.`,
      404,
      "Check the order ID and ensure it belongs to your account."
    );
  }

  const currentStatus = deriveOrderStatus(order.placedAt, order.cancelledAt, now);

  if (currentStatus === "CANCELLED") {
    throw new CommerceError(
      "ALREADY_CANCELLED",
      "This order has already been cancelled.",
      409
    );
  }

  if (currentStatus !== "PLACED" && currentStatus !== "ACCEPTED") {
    throw new CommerceError(
      "CANNOT_CANCEL",
      `Order cannot be cancelled in status ${currentStatus}. Cancellation is only allowed in PLACED or ACCEPTED.`,
      409,
      "Orders past ACCEPTED are already being prepared or delivered."
    );
  }

  await database
    .update(orders)
    .set({ cancelledAt: now })
    .where(eq(orders.id, order.id));

  return trackOrder(userId, order.id, database, now);
}
