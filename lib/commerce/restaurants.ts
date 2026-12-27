import { eq, ilike } from "drizzle-orm";
import { db as defaultDb, type Database } from "@/db";
import { dishes, restaurants, type VegType } from "@/db/schema";
import type { PublicUser } from "../auth";
import { CommerceError } from "./errors";
import { calculateDeliveryEtaMinutes, calculateTravelMinutes, haversineKm } from "./eta";

export interface SearchRestaurantsInput {
  city?: string;
  cuisine?: string;
  veg?: boolean;
  maxPrice?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  includeClosed?: boolean;
  query?: string;
  limit?: number;
}

export interface RestaurantSearchResult {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  distanceKm: number;
  etaMinutes: number;
  minDishPrice: number;
}

export async function searchRestaurants(
  user: PublicUser,
  filters: SearchRestaurantsInput = {},
  database: Database = defaultDb
): Promise<RestaurantSearchResult[]> {
  const targetCity = (filters.city ?? user.city).trim();
  const rows = await database
    .select()
    .from(restaurants)
    .where(ilike(restaurants.city, targetCity));

  const dishRows = await database.select().from(dishes);
  const dishesByRest = new Map<string, (typeof dishRows)[number][]>();
  for (const d of dishRows) {
    const list = dishesByRest.get(d.restaurantId) ?? [];
    list.push(d);
    dishesByRest.set(d.restaurantId, list);
  }

  const results: RestaurantSearchResult[] = [];

  for (const r of rows) {
    if (!filters.includeClosed && !r.isOpen) continue;
    if (
      filters.cuisine &&
      !r.cuisine.toLowerCase().includes(filters.cuisine.trim().toLowerCase())
    ) {
      continue;
    }
    if (filters.minRating !== undefined && r.rating < filters.minRating) {
      continue;
    }

    const restDishes = dishesByRest.get(r.id) ?? [];
    if (restDishes.length === 0) continue;

    let matchingDishes = restDishes;
    if (filters.veg) {
      matchingDishes = matchingDishes.filter((d) => d.vegType === "veg");
    }
    if (filters.maxPrice !== undefined) {
      matchingDishes = matchingDishes.filter((d) => d.price <= filters.maxPrice!);
    }
    if (filters.query) {
      const q = filters.query.trim().toLowerCase();
      const nameMatches = r.name.toLowerCase().includes(q);
      if (!nameMatches) {
        matchingDishes = matchingDishes.filter((d) =>
          d.name.toLowerCase().includes(q)
        );
      }
    }

    if (matchingDishes.length === 0) continue;

    const minPrep = Math.min(...matchingDishes.map((d) => d.prepMinutes));
    const minDishPrice = Math.min(...matchingDishes.map((d) => d.price));
    const { distanceKm, etaMinutes } = calculateDeliveryEtaMinutes(
      minPrep,
      user.lat,
      user.lng,
      r.lat,
      r.lng
    );

    if (
      filters.maxEtaMinutes !== undefined &&
      etaMinutes > filters.maxEtaMinutes
    ) {
      continue;
    }

    results.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      rating: r.rating,
      openHours: r.openHours,
      isOpen: r.isOpen,
      priceBand: r.priceBand,
      distanceKm,
      etaMinutes,
      minDishPrice,
    });
  }

  results.sort((a, b) => b.rating - a.rating || a.etaMinutes - b.etaMinutes);
  const limit = filters.limit ?? 20;
  return results.slice(0, limit);
}

export interface GetMenuInput {
  vegOnly?: boolean;
  maxPrice?: number;
  spiceMax?: number;
  query?: string;
}

export interface MenuDishResult {
  id: string;
  restaurantId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[] | null;
  price: number;
  prepMinutes: number;
  etaMinutes: number;
  rating: number;
}

export interface GetMenuResult {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    openHours: string;
    isOpen: boolean;
    priceBand: number;
    distanceKm: number;
    travelMinutes: number;
  };
  dishes: MenuDishResult[];
}

export async function getMenu(
  user: PublicUser,
  restaurantId: string,
  filters: GetMenuInput = {},
  database: Database = defaultDb
): Promise<GetMenuResult> {
  const [rest] = await database
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);

  if (!rest) {
    throw new CommerceError(
      "RESTAURANT_NOT_FOUND",
      `Restaurant ${restaurantId} not found.`,
      404,
      "Use search_restaurants to find valid restaurant IDs."
    );
  }

  const distanceKm = Number(
    haversineKm(user.lat, user.lng, rest.lat, rest.lng).toFixed(2)
  );
  const travelMinutes = calculateTravelMinutes(distanceKm);

  let restDishes = await database
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurantId));

  if (filters.vegOnly) {
    restDishes = restDishes.filter((d) => d.vegType === "veg");
  }
  if (filters.maxPrice !== undefined) {
    restDishes = restDishes.filter((d) => d.price <= filters.maxPrice!);
  }
  if (filters.spiceMax !== undefined) {
    restDishes = restDishes.filter((d) => d.spiceLevel <= filters.spiceMax!);
  }
  if (filters.query) {
    const q = filters.query.trim().toLowerCase();
    restDishes = restDishes.filter((d) => d.name.toLowerCase().includes(q));
  }

  return {
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
      cuisine: rest.cuisine,
      rating: rest.rating,
      openHours: rest.openHours,
      isOpen: rest.isOpen,
      priceBand: rest.priceBand,
      distanceKm,
      travelMinutes,
    },
    dishes: restDishes.map((d) => ({
      id: d.id,
      restaurantId: d.restaurantId,
      name: d.name,
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      spiceLevel: d.spiceLevel,
      allergens: d.allergens,
      price: d.price,
      prepMinutes: d.prepMinutes,
      etaMinutes: d.prepMinutes + travelMinutes,
      rating: d.rating,
    })),
  };
}
