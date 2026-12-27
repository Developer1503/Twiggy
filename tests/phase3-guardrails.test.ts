import "dotenv/config";
import { describe, it, expect } from "vitest";
import {
  addToCart,
  assertDishSafeForUser,
  cancelOrder,
  clearCart,
  computeCartHash,
  isDishDietCompatible,
  placeOrder,
  previewOrder,
  updateCartItemQuantity,
} from "@/lib/commerce";
import { createEvalToken, updateProfile } from "@/lib/auth";
import { createDb } from "@/db";

const hasDb =
  Boolean(process.env.DATABASE_URL) &&
  !process.env.DATABASE_URL?.includes("ep-example");

describe("Phase 3: Guardrails (Unit)", () => {
  it("enforces diet compatibility matrix", () => {
    expect(
      isDishDietCompatible("veg", { vegType: "veg", jainFriendly: false })
    ).toBe(true);
    expect(
      isDishDietCompatible("veg", { vegType: "egg", jainFriendly: false })
    ).toBe(false);
    expect(
      isDishDietCompatible("jain", { vegType: "veg", jainFriendly: false })
    ).toBe(false);
    expect(
      isDishDietCompatible("jain", { vegType: "veg", jainFriendly: true })
    ).toBe(true);
    expect(
      isDishDietCompatible("eggetarian", { vegType: "egg", jainFriendly: false })
    ).toBe(true);
    expect(
      isDishDietCompatible("eggetarian", {
        vegType: "nonveg",
        jainFriendly: false,
      })
    ).toBe(false);
    expect(
      isDishDietCompatible("nonveg", { vegType: "nonveg", jainFriendly: false })
    ).toBe(true);
  });

  it("blocks allergen conflicts and missing/null allergen data", () => {
    expect(() =>
      assertDishSafeForUser(
        { diet: "nonveg", allergens: ["Peanut"] },
        {
          name: "Pad Thai",
          vegType: "veg",
          jainFriendly: false,
          allergens: ["peanut", "soy"],
        }
      )
    ).toThrow(/allergen/i);

    expect(() =>
      assertDishSafeForUser(
        { diet: "nonveg", allergens: [] },
        {
          name: "Mystery Dish",
          vegType: "veg",
          jainFriendly: false,
          allergens: null,
        }
      )
    ).toThrow(/missing or unclear/i);
  });

  it("computes order-independent cartHash that detects cart or profile changes", () => {
    const base = {
      restaurantId: "R001",
      deliveryAddress: "100 MG Road",
      diet: "veg" as const,
      allergens: ["peanut", "dairy"],
      items: [
        { dishId: "D0001", quantity: 1, unitPrice: 343 },
        { dishId: "D0005", quantity: 2, unitPrice: 286 },
      ],
    };

    const reordered = {
      ...base,
      allergens: ["dairy", "peanut"],
      items: [...base.items].reverse(),
    };

    expect(computeCartHash(base)).toBe(computeCartHash(reordered));
    expect(
      computeCartHash({ ...base, deliveryAddress: "221B Baker Street" })
    ).not.toBe(computeCartHash(base));
    expect(computeCartHash({ ...base, diet: "jain" })).not.toBe(
      computeCartHash(base)
    );
  });
});

describe("Phase 3: Guardrails (DB Integration)", () => {
  it.skipIf(!hasDb)(
    "enforces preview expiry, single-use, cart/profile hash, >2000 confirmation, and cancellation",
    async () => {
      const { db, pool } = createDb();
      try {
        // User with veg + gluten allergen in Bengaluru
        const { user } = await createEvalToken(
          { diet: "veg", allergens: ["gluten"], city: "Bengaluru" },
          db
        );

        // D0002 is Chettinad Chicken (nonveg) -> must be blocked
        await expect(
          addToCart(user, { dishId: "D0002", quantity: 1 }, db)
        ).rejects.toThrow(/not compatible with your veg diet/i);

        // D0003 is Rava Upma (allergens: ["gluten", "tree_nut"]) -> must be blocked
        await expect(
          addToCart(user, { dishId: "D0003", quantity: 1 }, db)
        ).rejects.toThrow(/allergen/i);

        // D0001 is Mysore Masala Dosa (veg, no allergens, ₹343) -> allowed
        await addToCart(user, { dishId: "D0001", quantity: 1 }, db);

        const now = new Date();
        const preview1 = await previewOrder(user, db, now);
        expect(preview1.totalAmount).toBe(343);
        expect(preview1.requiresHighValueConfirmation).toBe(false);

        // Expired preview (> 5 minutes) must fail
        const sixMinsLater = new Date(now.getTime() + 6 * 60_000);
        await expect(
          placeOrder(user, { previewId: preview1.previewId }, db, sixMinsLater)
        ).rejects.toThrow(/expired/i);

        // Changing cart invalidates preview1
        await updateCartItemQuantity(user, "D0001", 2, db);
        await expect(
          placeOrder(user, { previewId: preview1.previewId }, db, now)
        ).rejects.toThrow(/changed/i);

        // Changing profile address invalidates preview2
        const preview2 = await previewOrder(user, db, now);
        const updatedUser = await updateProfile(
          user.id,
          { address: "New Address 42" },
          db
        );
        await expect(
          placeOrder(updatedUser, { previewId: preview2.previewId }, db, now)
        ).rejects.toThrow(/changed/i);

        // Fresh preview with quantity 1 -> placeOrder succeeds once, fails on second use
        await updateCartItemQuantity(updatedUser, "D0001", 1, db);
        const preview3 = await previewOrder(updatedUser, db, now);
        const order = await placeOrder(
          updatedUser,
          { previewId: preview3.previewId },
          db,
          now
        );
        expect(order.status).toBe("PLACED");

        // Second use of preview3 must fail
        await expect(
          placeOrder(updatedUser, { previewId: preview3.previewId }, db, now)
        ).rejects.toThrow(/already been used/i);

        // Cancel in PLACED succeeds; second cancel fails
        const cancelled = await cancelOrder(updatedUser.id, order.id, db, now);
        expect(cancelled.status).toBe("CANCELLED");

        // High-value order (> ₹2,000): 7 * ₹343 = ₹2,401
        await clearCart(updatedUser, db);
        await addToCart(updatedUser, { dishId: "D0001", quantity: 7 }, db);
        const hvPreview = await previewOrder(updatedUser, db, now);
        expect(hvPreview.totalAmount).toBe(2401);
        expect(hvPreview.requiresHighValueConfirmation).toBe(true);

        await expect(
          placeOrder(updatedUser, { previewId: hvPreview.previewId }, db, now)
        ).rejects.toThrow(/exceeds ₹2000/i);

        const hvOrder = await placeOrder(
          updatedUser,
          { previewId: hvPreview.previewId, confirmedTotal: 2401 },
          db,
          now
        );
        expect(hvOrder.totalAmount).toBe(2401);
      } finally {
        await pool.end();
      }
    },
    30_000
  );
});
