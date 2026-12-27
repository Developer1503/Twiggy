import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

let poolInstance: Pool | null = null;

function getPool(): Pool {
  if (!poolInstance) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is not set");
    }
    poolInstance = new Pool({ connectionString });
  }
  return poolInstance;
}

export function createDb(connectionString?: string) {
  const pool = connectionString ? new Pool({ connectionString }) : getPool();
  return { db: drizzle(pool, { schema }), pool };
}

export const db = new Proxy({} as ReturnType<typeof drizzle<typeof schema>>, {
  get(_target, prop) {
    const instance = drizzle(getPool(), { schema });
    const value = instance[prop as keyof typeof instance];
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export type Database = ReturnType<typeof drizzle<typeof schema>>;
