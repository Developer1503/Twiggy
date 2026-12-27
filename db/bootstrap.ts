import { count, sql } from "drizzle-orm";
import { db } from "./index";
import { restaurants } from "./schema";
import { seedDatabase } from "./seed";

let bootstrapPromise: Promise<void> | null = null;

async function runBootstrap(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "users" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "email" text NOT NULL UNIQUE,
      "password_hash" text NOT NULL,
      "name" text NOT NULL,
      "address" text NOT NULL,
      "city" text NOT NULL,
      "lat" double precision NOT NULL,
      "lng" double precision NOT NULL,
      "diet" text NOT NULL,
      "allergens" jsonb DEFAULT '[]'::jsonb NOT NULL,
      "default_budget" integer,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL,
      "updated_at" timestamp with time zone DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "auth_tokens" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "token_hash" text NOT NULL UNIQUE,
      "expires_at" timestamp with time zone NOT NULL,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    );
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS "auth_tokens_user_id_idx" ON "auth_tokens" ("user_id");`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "restaurants" (
      "id" text PRIMARY KEY NOT NULL,
      "name" text NOT NULL,
      "city" text NOT NULL,
      "cuisine" text NOT NULL,
      "description" text NOT NULL,
      "lat" double precision NOT NULL,
      "lng" double precision NOT NULL,
      "rating" double precision NOT NULL,
      "open_hours" text NOT NULL,
      "is_open" boolean NOT NULL,
      "price_band" integer NOT NULL
    );
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS "restaurants_city_idx" ON "restaurants" ("city");`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS "restaurants_cuisine_idx" ON "restaurants" ("cuisine");`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "dishes" (
      "id" text PRIMARY KEY NOT NULL,
      "restaurant_id" text NOT NULL REFERENCES "restaurants"("id") ON DELETE CASCADE,
      "name" text NOT NULL,
      "veg_type" text NOT NULL,
      "jain_friendly" boolean NOT NULL,
      "spice_level" integer NOT NULL,
      "allergens" jsonb,
      "price" integer NOT NULL,
      "prep_minutes" integer NOT NULL,
      "rating" double precision NOT NULL
    );
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS "dishes_restaurant_id_idx" ON "dishes" ("restaurant_id");`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "carts" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
      "restaurant_id" text REFERENCES "restaurants"("id"),
      "updated_at" timestamp with time zone DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "cart_items" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "cart_id" uuid NOT NULL REFERENCES "carts"("id") ON DELETE CASCADE,
      "dish_id" text NOT NULL REFERENCES "dishes"("id") ON DELETE CASCADE,
      "quantity" integer NOT NULL,
      "updated_at" timestamp with time zone DEFAULT now() NOT NULL
    );
  `);
  await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "cart_items_cart_dish_uidx" ON "cart_items" ("cart_id", "dish_id");`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "order_previews" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "restaurant_id" text NOT NULL REFERENCES "restaurants"("id"),
      "cart_snapshot" jsonb NOT NULL,
      "cart_hash" text NOT NULL,
      "total_amount" integer NOT NULL,
      "delivery_address" text NOT NULL,
      "expires_at" timestamp with time zone NOT NULL,
      "consumed_at" timestamp with time zone,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL
    );
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS "order_previews_user_id_idx" ON "order_previews" ("user_id");`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "orders" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "restaurant_id" text NOT NULL REFERENCES "restaurants"("id"),
      "preview_id" uuid NOT NULL UNIQUE REFERENCES "order_previews"("id"),
      "total_amount" integer NOT NULL,
      "delivery_address" text NOT NULL,
      "estimated_minutes" integer NOT NULL,
      "placed_at" timestamp with time zone DEFAULT now() NOT NULL,
      "cancelled_at" timestamp with time zone
    );
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS "orders_user_id_idx" ON "orders" ("user_id");`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "order_items" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "order_id" uuid NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
      "dish_id" text NOT NULL REFERENCES "dishes"("id"),
      "dish_name" text NOT NULL,
      "quantity" integer NOT NULL,
      "unit_price" integer NOT NULL
    );
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS "order_items_order_id_idx" ON "order_items" ("order_id");`);

  const [restCount] = await db.select({ value: count() }).from(restaurants);
  if ((restCount?.value ?? 0) < 120) {
    await seedDatabase(db);
  }
}

export async function ensureSchemaAndSeed(): Promise<void> {
  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap().catch((err) => {
      bootstrapPromise = null;
      throw err;
    });
  }
  return bootstrapPromise;
}
