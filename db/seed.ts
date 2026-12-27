import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { createDb, type Database } from "./index";
import { restaurants, dishes, type VegType } from "./schema";
import bundledRestaurants from "@/twiggy_genie_v1/restaurants.json";
import bundledDishes from "@/twiggy_genie_v1/dishes.json";

export interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export function loadSeedData(dataDir?: string) {
  if (dataDir) {
    const restaurantsPath = path.join(dataDir, "restaurants.json");
    const dishesPath = path.join(dataDir, "dishes.json");

    const rawRestaurants = JSON.parse(
      fs.readFileSync(restaurantsPath, "utf-8")
    ) as RawRestaurant[];
    const rawDishes = JSON.parse(
      fs.readFileSync(dishesPath, "utf-8")
    ) as RawDish[];

    return { rawRestaurants, rawDishes };
  }

  return {
    rawRestaurants: bundledRestaurants as RawRestaurant[],
    rawDishes: bundledDishes as RawDish[],
  };
}

export async function seedDatabase(
  db: Database,
  dataDir?: string
) {
  const { rawRestaurants, rawDishes } = loadSeedData(dataDir);

  if (rawRestaurants.length > 0) {
    await db
      .insert(restaurants)
      .values(
        rawRestaurants.map((r) => ({
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.open_hours,
          isOpen: r.is_open,
          priceBand: r.price_band,
        }))
      )
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: sql`excluded.name`,
          city: sql`excluded.city`,
          cuisine: sql`excluded.cuisine`,
          description: sql`excluded.description`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          rating: sql`excluded.rating`,
          openHours: sql`excluded.open_hours`,
          isOpen: sql`excluded.is_open`,
          priceBand: sql`excluded.price_band`,
        },
      });
  }

  const chunkSize = 500;
  for (let i = 0; i < rawDishes.length; i += chunkSize) {
    const chunk = rawDishes.slice(i, i + chunkSize);
    await db
      .insert(dishes)
      .values(
        chunk.map((d) => ({
          id: d.id,
          restaurantId: d.restaurant_id,
          name: d.name,
          vegType: d.veg_type,
          jainFriendly: d.jain_friendly,
          spiceLevel: d.spice_level,
          allergens: d.allergens,
          price: d.price,
          prepMinutes: d.prep_minutes,
          rating: d.rating,
        }))
      )
      .onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`,
          spiceLevel: sql`excluded.spice_level`,
          allergens: sql`excluded.allergens`,
          price: sql`excluded.price`,
          prepMinutes: sql`excluded.prep_minutes`,
          rating: sql`excluded.rating`,
        },
      });
  }

  return {
    restaurantsSeeded: rawRestaurants.length,
    dishesSeeded: rawDishes.length,
  };
}

const isDirectExecution =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1]?.replace(/\\/g, "/").endsWith("db/seed.ts");

if (isDirectExecution) {
  (async () => {
    const { db, pool } = createDb();
    try {
      const result = await seedDatabase(db);
      console.log(
        `Seeded ${result.restaurantsSeeded} restaurants and ${result.dishesSeeded} dishes.`
      );
    } finally {
      await pool.end();
    }
  })().catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
}
