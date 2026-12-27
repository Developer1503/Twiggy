import { and, eq } from "drizzle-orm";
import { db as defaultDb, type Database } from "@/db";
import { cartItems, carts, dishes, restaurants, type VegType } from "@/db/schema";
import type { PublicUser } from "../auth";
import { CommerceError } from "./errors";
import { calculateDeliveryEtaMinutes } from "./eta";
import { assertDishSafeForUser } from "./guardrails";

export interface CartItemView {
  dishId: string;
  dishName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  prepMinutes: number;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: string[] | null;
}

export interface CartView {
  cartId: string | null;
  restaurant: {
    id: string;
    name: string;
    city: string;
    isOpen: boolean;
  } | null;
  items: CartItemView[];
  subtotal: number;
  itemCount: number;
  estimatedMinutes: number;
}

export async function viewCart(
  user: PublicUser,
  database: Database = defaultDb
): Promise<CartView> {
  const [cart] = await database
    .select()
    .from(carts)
    .where(eq(carts.userId, user.id))
    .limit(1);

  if (!cart || !cart.restaurantId) {
    return {
      cartId: cart?.id ?? null,
      restaurant: null,
      items: [],
      subtotal: 0,
      itemCount: 0,
      estimatedMinutes: 0,
    };
  }

  const [rest] = await database
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurantId))
    .limit(1);

  const rows = await database
    .select({
      item: cartItems,
      dish: dishes,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (rows.length === 0 || !rest) {
    return {
      cartId: cart.id,
      restaurant: null,
      items: [],
      subtotal: 0,
      itemCount: 0,
      estimatedMinutes: 0,
    };
  }

  const items: CartItemView[] = rows.map(({ item, dish }) => ({
    dishId: dish.id,
    dishName: dish.name,
    quantity: item.quantity,
    unitPrice: dish.price,
    lineTotal: dish.price * item.quantity,
    prepMinutes: dish.prepMinutes,
    vegType: dish.vegType,
    jainFriendly: dish.jainFriendly,
    allergens: dish.allergens,
  }));

  const subtotal = items.reduce((sum, i) => sum + i.lineTotal, 0);
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const maxPrep = Math.max(...items.map((i) => i.prepMinutes));
  const { etaMinutes } = calculateDeliveryEtaMinutes(
    maxPrep,
    user.lat,
    user.lng,
    rest.lat,
    rest.lng
  );

  return {
    cartId: cart.id,
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
      isOpen: rest.isOpen,
    },
    items,
    subtotal,
    itemCount,
    estimatedMinutes: etaMinutes,
  };
}

export async function addToCart(
  user: PublicUser,
  input: {
    dishId: string;
    quantity?: number;
    setQuantity?: boolean;
    replaceIfDifferentRestaurant?: boolean;
  },
  database: Database = defaultDb
): Promise<CartView> {
  const quantity = input.quantity ?? 1;
  if (input.setQuantity) {
    return updateCartItemQuantity(user, input.dishId, quantity, database);
  }
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new CommerceError(
      "INVALID_QUANTITY",
      "Quantity must be a positive integer.",
      400,
      "Pass a whole number >= 1 for quantity."
    );
  }

  const [dish] = await database
    .select()
    .from(dishes)
    .where(eq(dishes.id, input.dishId))
    .limit(1);

  if (!dish) {
    throw new CommerceError(
      "DISH_NOT_FOUND",
      `Dish ${input.dishId} not found.`,
      404,
      "Use get_menu to find valid dish IDs."
    );
  }

  const [rest] = await database
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, dish.restaurantId))
    .limit(1);

  if (!rest) {
    throw new CommerceError("RESTAURANT_NOT_FOUND", "Restaurant not found.", 404);
  }

  if (!rest.isOpen) {
    throw new CommerceError(
      "RESTAURANT_CLOSED",
      `${rest.name} is currently closed and cannot take orders.`,
      409,
      "Search for open restaurants instead."
    );
  }

  assertDishSafeForUser(user, {
    name: dish.name,
    vegType: dish.vegType,
    jainFriendly: dish.jainFriendly,
    allergens: dish.allergens,
  });

  let [cart] = await database
    .select()
    .from(carts)
    .where(eq(carts.userId, user.id))
    .limit(1);

  if (!cart) {
    [cart] = await database
      .insert(carts)
      .values({
        userId: user.id,
        restaurantId: rest.id,
      })
      .returning();
  } else if (cart.restaurantId && cart.restaurantId !== rest.id) {
    const existingItems = await database
      .select({ id: cartItems.id })
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id))
      .limit(1);

    if (existingItems.length > 0 && !input.replaceIfDifferentRestaurant) {
      throw new CommerceError(
        "DIFFERENT_RESTAURANT",
        `Your cart already contains items from another restaurant (${cart.restaurantId}). Only one restaurant per cart is allowed.`,
        409,
        "Clear your cart first or order from the current restaurant."
      );
    }

    await database.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await database
      .update(carts)
      .set({ restaurantId: rest.id, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));
  } else if (!cart.restaurantId) {
    await database
      .update(carts)
      .set({ restaurantId: rest.id, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));
  }

  const [existingItem] = await database
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dish.id)))
    .limit(1);

  if (existingItem) {
    await database
      .update(cartItems)
      .set({
        quantity: existingItem.quantity + quantity,
        updatedAt: new Date(),
      })
      .where(eq(cartItems.id, existingItem.id));
  } else {
    await database.insert(cartItems).values({
      cartId: cart.id,
      dishId: dish.id,
      quantity,
    });
  }

  return viewCart(user, database);
}

export async function updateCartItemQuantity(
  user: PublicUser,
  dishId: string,
  quantity: number,
  database: Database = defaultDb
): Promise<CartView> {
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new CommerceError(
      "INVALID_QUANTITY",
      "Quantity must be a non-negative integer.",
      400
    );
  }

  const [cart] = await database
    .select()
    .from(carts)
    .where(eq(carts.userId, user.id))
    .limit(1);

  if (!cart) {
    return viewCart(user, database);
  }

  if (quantity === 0) {
    await database
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)));

    const remaining = await database
      .select({ id: cartItems.id })
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id))
      .limit(1);

    if (remaining.length === 0) {
      await database
        .update(carts)
        .set({ restaurantId: null, updatedAt: new Date() })
        .where(eq(carts.id, cart.id));
    }
  } else {
    const [existing] = await database
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)))
      .limit(1);

    if (!existing) {
      return addToCart(user, { dishId, quantity }, database);
    }

    const [dish] = await database
      .select()
      .from(dishes)
      .where(eq(dishes.id, dishId))
      .limit(1);

    if (dish) {
      assertDishSafeForUser(user, {
        name: dish.name,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        allergens: dish.allergens,
      });
    }

    await database
      .update(cartItems)
      .set({ quantity, updatedAt: new Date() })
      .where(eq(cartItems.id, existing.id));
  }

  return viewCart(user, database);
}

export async function clearCart(
  user: PublicUser,
  database: Database = defaultDb
): Promise<CartView> {
  const [cart] = await database
    .select()
    .from(carts)
    .where(eq(carts.userId, user.id))
    .limit(1);

  if (cart) {
    await database.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await database
      .update(carts)
      .set({ restaurantId: null, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));
  }

  return viewCart(user, database);
}
