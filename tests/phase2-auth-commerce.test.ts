import "dotenv/config";
import { describe, it, expect } from "vitest";
import {
  authenticateBearer,
  createEvalToken,
  generateToken,
  hashPassword,
  hashToken,
  loginUser,
  signupUser,
  updateProfile,
  verifyPassword,
} from "@/lib/auth";
import {
  addToCart,
  calculateDeliveryEtaMinutes,
  calculateTravelMinutes,
  clearCart,
  deriveOrderStatus,
  getMenu,
  haversineKm,
  searchRestaurants,
  updateCartItemQuantity,
  viewCart,
} from "@/lib/commerce";
import { createDb } from "@/db";

const hasDb =
  Boolean(process.env.DATABASE_URL) &&
  !process.env.DATABASE_URL?.includes("ep-example");

describe("Phase 2: Auth & Commerce (Unit)", () => {
  it("hashes and verifies passwords with per-user salt", () => {
    const h1 = hashPassword("secret123");
    const h2 = hashPassword("secret123");
    expect(h1).not.toBe(h2);
    expect(verifyPassword("secret123", h1)).toBe(true);
    expect(verifyPassword("wrong", h1)).toBe(false);
    expect(verifyPassword("secret123", "badhash")).toBe(false);
  });

  it("hashes bearer tokens with SHA-256", () => {
    const { rawToken, tokenHash } = generateToken();
    expect(rawToken).toHaveLength(64);
    expect(tokenHash).toBe(hashToken(rawToken));
    expect(tokenHash).not.toBe(rawToken);
  });

  it("calculates distance-based travel and delivery ETA at 25 km/h + 2m buffer", () => {
    const dist = haversineKm(12.9716, 77.5946, 12.9716, 77.5946);
    expect(dist).toBe(0);
    expect(calculateTravelMinutes(0)).toBe(2);
    expect(calculateTravelMinutes(5)).toBe(14); // 5/25*60 = 12 + 2 = 14
    const eta = calculateDeliveryEtaMinutes(15, 12.9716, 77.5946, 12.9716, 77.5946);
    expect(eta.etaMinutes).toBe(17);
  });

  it("derives order status from elapsed time without background workers", () => {
    const placedAt = new Date("2026-01-01T12:00:00Z");
    const at = (mins: number) =>
      new Date(placedAt.getTime() + mins * 60_000);

    expect(deriveOrderStatus(placedAt, null, at(0))).toBe("PLACED");
    expect(deriveOrderStatus(placedAt, null, at(0.5))).toBe("PLACED");
    expect(deriveOrderStatus(placedAt, null, at(1))).toBe("ACCEPTED");
    expect(deriveOrderStatus(placedAt, null, at(3))).toBe("PREPARING");
    expect(deriveOrderStatus(placedAt, null, at(12))).toBe("OUT_FOR_DELIVERY");
    expect(deriveOrderStatus(placedAt, null, at(25))).toBe("DELIVERED");
    expect(deriveOrderStatus(placedAt, at(2), at(30))).toBe("CANCELLED");
  });
});

describe("Phase 2: Auth & Commerce (DB Integration)", () => {
  it.skipIf(!hasDb)(
    "supports signup, login, eval token, profile update, search, menu, and cart rules",
    async () => {
      const { db, pool } = createDb();
      try {
        const email = `test-${Date.now()}@twiggy.local`;
        const signedUp = await signupUser(
          {
            email,
            password: "password123",
            name: "Test User",
            address: "100 MG Road",
            city: "Bengaluru",
            diet: "veg",
            allergens: ["peanut"],
            defaultBudget: 500,
          },
          db
        );
        expect(signedUp.user.email).toBe(email);

        const loggedIn = await loginUser(email, "password123", db);
        const authed = await authenticateBearer(
          `Bearer ${loggedIn.token}`,
          db
        );
        expect(authed?.id).toBe(signedUp.user.id);

        const invalidAuth = await authenticateBearer("Bearer invalid-token", db);
        expect(invalidAuth).toBeNull();

        const updated = await updateProfile(
          signedUp.user.id,
          { defaultBudget: 700 },
          db
        );
        expect(updated.defaultBudget).toBe(700);

        const evalRes = await createEvalToken(
          { diet: "jain", allergens: ["gluten"], city: "Mumbai", budget: 400 },
          db
        );
        const evalUser = await authenticateBearer(`Bearer ${evalRes.token}`, db);
        expect(evalUser?.diet).toBe("jain");
        expect(evalUser?.city).toBe("Mumbai");

        const results = await searchRestaurants(
          signedUp.user,
          { veg: true, minRating: 4.0, maxEtaMinutes: 45 },
          db
        );
        expect(results.length).toBeGreaterThan(0);
        expect(results[0]).not.toHaveProperty("description");

        const menu = await getMenu(signedUp.user, "R001", { vegOnly: true }, db);
        expect(menu.restaurant.id).toBe("R001");
        expect(menu.dishes.every((d) => d.vegType === "veg")).toBe(true);

        // Add to cart from R001
        const cart1 = await addToCart(
          signedUp.user,
          { dishId: "D0001", quantity: 1 },
          db
        );
        expect(cart1.itemCount).toBe(1);
        expect(cart1.restaurant?.id).toBe("R001");

        // Adding from another open restaurant in Bengaluru should fail
        const otherOpen = results.find((r) => r.id !== "R001");
        if (otherOpen) {
          const otherMenu = await getMenu(signedUp.user, otherOpen.id, {}, db);
          const otherDish = otherMenu.dishes[0];
          if (otherDish) {
            await expect(
              addToCart(signedUp.user, { dishId: otherDish.id, quantity: 1 }, db)
            ).rejects.toThrow(/Only one restaurant per cart/);
          }
        }

        // Update quantity and clear
        const cart2 = await updateCartItemQuantity(
          signedUp.user,
          "D0001",
          2,
          db
        );
        expect(cart2.itemCount).toBe(2);

        const cleared = await clearCart(signedUp.user, db);
        expect(cleared.itemCount).toBe(0);
        expect((await viewCart(signedUp.user, db)).items).toHaveLength(0);
      } finally {
        await pool.end();
      }
    },
    30_000
  );
});
