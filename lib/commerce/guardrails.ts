import crypto from "node:crypto";
import type { DietType, VegType } from "@/db/schema";
import type { PublicUser } from "../auth";
import { CommerceError } from "./errors";

export const HIGH_VALUE_THRESHOLD = 2000;
export const PREVIEW_TTL_MINUTES = 5;

export function isDishDietCompatible(
  diet: DietType,
  dish: { vegType: VegType; jainFriendly: boolean }
): boolean {
  switch (diet) {
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "nonveg":
      return true;
  }
}

export function assertDishSafeForUser(
  user: Pick<PublicUser, "diet" | "allergens">,
  dish: {
    name: string;
    vegType: VegType;
    jainFriendly: boolean;
    allergens: string[] | null | undefined;
  }
): void {
  if (!isDishDietCompatible(user.diet, dish)) {
    throw new CommerceError(
      "DIET_VIOLATION",
      `"${dish.name}" (${dish.vegType}${dish.jainFriendly ? ", jain-friendly" : ""}) is not compatible with your ${user.diet} diet.`,
      422,
      `Choose a dish compatible with your ${user.diet} diet.`
    );
  }

  if (!Array.isArray(dish.allergens)) {
    throw new CommerceError(
      "ALLERGEN_DATA_MISSING",
      `Allergen information for "${dish.name}" is missing or unclear, so it cannot be ordered safely.`,
      422,
      "Choose a dish with verified allergen information."
    );
  }

  const userAllergens = new Set(
    user.allergens.map((a) => a.trim().toLowerCase()).filter(Boolean)
  );
  const conflicts = dish.allergens
    .map((a) => a.trim().toLowerCase())
    .filter((a) => userAllergens.has(a));

  if (conflicts.length > 0) {
    throw new CommerceError(
      "ALLERGEN_CONFLICT",
      `"${dish.name}" contains allergen(s) you avoid: ${conflicts.join(", ")}.`,
      422,
      "Choose an alternative dish without those allergens."
    );
  }
}

export function computeCartHash(input: {
  restaurantId: string;
  deliveryAddress: string;
  diet: DietType;
  allergens: string[];
  items: { dishId: string; quantity: number; unitPrice: number }[];
}): string {
  const canonical = {
    restaurantId: input.restaurantId,
    deliveryAddress: input.deliveryAddress.trim(),
    diet: input.diet,
    allergens: [...input.allergens].map((a) => a.trim().toLowerCase()).sort(),
    items: [...input.items]
      .map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
      }))
      .sort((a, b) => a.dishId.localeCompare(b.dishId)),
  };
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
}
