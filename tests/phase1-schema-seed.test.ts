import "dotenv/config";
import { describe, it, expect } from "vitest";
import { count, eq } from "drizzle-orm";
import { loadSeedData, seedDatabase } from "@/db/seed";
import {
  users,
  authTokens,
  restaurants,
  dishes,
  carts,
  cartItems,
  orderPreviews,
  orders,
  orderItems,
} from "@/db/schema";
import { createDb } from "@/db";

describe("Phase 1: Schema & Seed", () => {
  it("loads exactly 120 restaurants and 3,000 dishes with preserved IDs", () => {
    const { rawRestaurants, rawDishes } = loadSeedData();

    expect(rawRestaurants).toHaveLength(120);
    expect(rawRestaurants[0]?.id).toBe("R001");
    expect(rawRestaurants[119]?.id).toBe("R120");

    expect(rawDishes).toHaveLength(3000);
    expect(rawDishes[0]?.id).toBe("D0001");
    expect(rawDishes[2999]?.id).toBe("D3000");

    const restaurantIds = new Set(rawRestaurants.map((r) => r.id));
    for (const dish of rawDishes) {
      expect(restaurantIds.has(dish.restaurant_id)).toBe(true);
      expect(["veg", "egg", "nonveg"]).toContain(dish.veg_type);
      expect(Array.isArray(dish.allergens)).toBe(true);
    }
  });

  it("exports all required Drizzle tables", () => {
    expect(users).toBeDefined();
    expect(authTokens).toBeDefined();
    expect(restaurants).toBeDefined();
    expect(dishes).toBeDefined();
    expect(carts).toBeDefined();
    expect(cartItems).toBeDefined();
    expect(orderPreviews).toBeDefined();
    expect(orders).toBeDefined();
    expect(orderItems).toBeDefined();
  });

  const hasDb =
    Boolean(process.env.DATABASE_URL) &&
    !process.env.DATABASE_URL?.includes("ep-example");

  it.skipIf(!hasDb)(
    "seeds Postgres idempotently with 120 restaurants and 3,000 dishes",
    async () => {
      const { db, pool } = createDb();
      try {
        await seedDatabase(db);
        await seedDatabase(db);

        const [restCount] = await db.select({ value: count() }).from(restaurants);
        const [dishCount] = await db.select({ value: count() }).from(dishes);
        expect(restCount?.value).toBe(120);
        expect(dishCount?.value).toBe(3000);

        const [r001] = await db
          .select()
          .from(restaurants)
          .where(eq(restaurants.id, "R001"));
        const [d0001] = await db
          .select()
          .from(dishes)
          .where(eq(dishes.id, "D0001"));

        expect(r001?.name).toBe("Chaat Hub 1");
        expect(d0001?.restaurantId).toBe("R001");
      } finally {
        await pool.end();
      }
    },
    30_000
  );
});
