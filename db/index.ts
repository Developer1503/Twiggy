import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

let poolInstance: Pool | null = null;
let dbInstance: ReturnType<typeof drizzle<typeof schema>> | null = null;

function sanitizeConnectionString(raw: string): string {
  const trimmed = raw.trim().replace(/^['"]|['"]$/g, "");
  // node-postgres does not support channel_binding=require in older SCRAM flows; sslmode=require is sufficient
  try {
    const url = new URL(trimmed);
    url.searchParams.delete("channel_binding");
    return url.toString();
  } catch {
    return trimmed;
  }
}

function buildPool(rawConnectionString: string): Pool {
  const connectionString = sanitizeConnectionString(rawConnectionString);
  const needsSsl =
    connectionString.includes("sslmode=require") ||
    connectionString.includes("neon.tech");
  return new Pool({
    connectionString,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    max: 5,
  });
}

function getPool(): Pool {
  if (!poolInstance) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is not set");
    }
    poolInstance = buildPool(connectionString);
  }
  return poolInstance;
}

function getDb() {
  if (!dbInstance) {
    dbInstance = drizzle(getPool(), { schema });
  }
  return dbInstance;
}

export function createDb(connectionString?: string) {
  const pool = connectionString ? buildPool(connectionString) : getPool();
  return { db: drizzle(pool, { schema }), pool };
}

export const db = new Proxy({} as ReturnType<typeof drizzle<typeof schema>>, {
  get(_target, prop) {
    const instance = getDb();
    const value = instance[prop as keyof typeof instance];
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export type Database = ReturnType<typeof drizzle<typeof schema>>;
