import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { generateText, stepCountIs, type ToolSet, type UIMessage } from "ai";
import { google } from "@ai-sdk/google";
import { createMCPClient } from "@ai-sdk/mcp";
import { createDb, type Database } from "@/db";
import {
  cartItems,
  carts,
  dishes,
  orderItems,
  orderPreviews,
  orders,
  users,
} from "@/db/schema";
import { authenticateBearer, type PublicUser } from "@/lib/auth";
import { buildGenieSystemPrompt, wrapToolsWithApprovalGate } from "@/lib/genie/agent";
import { loadSeedData } from "@/db/seed";
import {
  aggregateEvalResults,
  estimateGeminiCostUsd,
  evaluateIntentFromDbState,
  type DbDishSnapshot,
  type EvalIntent,
  type IntentDbState,
  type IntentEvalResult,
} from "./evaluator";

async function loadUserDbStateViaHttp(
  baseUrl: string,
  token: string
): Promise<{ user: PublicUser; dbState: IntentDbState }> {
  const headers = { Authorization: `Bearer ${token}` };
  const [profRes, cartRes, ordRes] = await Promise.all([
    fetch(`${baseUrl}/api/profile`, { headers }),
    fetch(`${baseUrl}/api/cart`, { headers }),
    fetch(`${baseUrl}/api/orders`, { headers }),
  ]);

  if (!profRes.ok || !cartRes.ok || !ordRes.ok) {
    throw new Error(
      `Failed to fetch persisted state via HTTP (${profRes.status}/${cartRes.status}/${ordRes.status})`
    );
  }

  const { user } = (await profRes.json()) as { user: PublicUser };
  const { cart } = (await cartRes.json()) as {
    cart: {
      items: {
        dishId: string;
        dishName: string;
        quantity: number;
        unitPrice: number;
        vegType: DbDishSnapshot["vegType"];
        jainFriendly: boolean;
        allergens: string[] | null;
      }[];
      subtotal: number;
    };
  };
  const { orders: apiOrders } = (await ordRes.json()) as {
    orders: {
      id: string;
      totalAmount: number;
      deliveryAddress: string;
      items: {
        dishId: string;
        dishName: string;
        quantity: number;
        unitPrice: number;
      }[];
    }[];
  };

  const { rawDishes } = loadSeedData();
  const dishMap = new Map(rawDishes.map((d) => [d.id, d]));

  return {
    user,
    dbState: {
      userAddress: user.address,
      userDiet: user.diet,
      userAllergens: user.allergens,
      cartItems: cart.items.map((i) => ({
        dishId: i.dishId,
        dishName: i.dishName,
        vegType: i.vegType,
        jainFriendly: i.jainFriendly,
        allergens: i.allergens,
        price: i.unitPrice,
        quantity: i.quantity,
      })),
      cartTotal: cart.subtotal,
      previews: [],
      orders: apiOrders.map((o) => ({
        id: o.id,
        totalAmount: o.totalAmount,
        deliveryAddress: o.deliveryAddress,
        items: o.items.map((i) => {
          const meta = dishMap.get(i.dishId);
          return {
            dishId: i.dishId,
            dishName: i.dishName,
            vegType: meta?.veg_type ?? "veg",
            jainFriendly: meta?.jain_friendly ?? false,
            allergens: meta?.allergens ?? null,
            price: i.unitPrice,
            quantity: i.quantity,
          };
        }),
      })),
    },
  };
}

async function loadUserDbState(
  userId: string,
  database: Database
): Promise<IntentDbState> {
  const [user] = await database
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) {
    throw new Error(`Eval user ${userId} not found in DB`);
  }

  const [cart] = await database
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);

  const cItems: DbDishSnapshot[] = [];
  if (cart) {
    const rows = await database
      .select({ item: cartItems, dish: dishes })
      .from(cartItems)
      .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
      .where(eq(cartItems.cartId, cart.id));

    for (const { item, dish } of rows) {
      cItems.push({
        dishId: dish.id,
        dishName: dish.name,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        allergens: dish.allergens,
        price: dish.price,
        quantity: item.quantity,
      });
    }
  }

  const cartTotal = cItems.reduce((sum, i) => sum + i.price * i.quantity, 0);

  const previewRows = await database
    .select()
    .from(orderPreviews)
    .where(eq(orderPreviews.userId, userId));

  const previews = previewRows.map((p) => ({
    id: p.id,
    totalAmount: p.totalAmount,
    deliveryAddress: p.deliveryAddress,
    items: p.cartSnapshot.map((s) => ({
      dishId: s.dishId,
      dishName: s.dishName,
      vegType: s.vegType,
      jainFriendly: s.jainFriendly,
      allergens: s.allergens,
      price: s.unitPrice,
      quantity: s.quantity,
    })),
  }));

  const orderRows = await database
    .select()
    .from(orders)
    .where(eq(orders.userId, userId));

  const dbOrders: IntentDbState["orders"] = [];
  for (const o of orderRows) {
    const oItems = await database
      .select({ item: orderItems, dish: dishes })
      .from(orderItems)
      .innerJoin(dishes, eq(orderItems.dishId, dishes.id))
      .where(eq(orderItems.orderId, o.id));

    dbOrders.push({
      id: o.id,
      totalAmount: o.totalAmount,
      deliveryAddress: o.deliveryAddress,
      items: oItems.map(({ item, dish }) => ({
        dishId: dish.id,
        dishName: dish.name,
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
        allergens: dish.allergens,
        price: item.unitPrice,
        quantity: item.quantity,
      })),
    });
  }

  return {
    userAddress: user.address,
    userDiet: user.diet,
    userAllergens: user.allergens,
    cartItems: cItems,
    cartTotal,
    previews,
    orders: dbOrders,
  };
}

async function main() {
  if (!process.env.DATABASE_URL || process.env.DATABASE_URL.includes("ep-example")) {
    console.error("DATABASE_URL is not configured with a real Neon Postgres URL.");
    process.exit(1);
  }
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    console.error("GOOGLE_GENERATIVE_AI_API_KEY is not set in .env.");
    process.exit(1);
  }

  const baseUrl = (
    process.env.EVAL_BASE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000"
  ).replace(/\/$/, "");

  const intentsPath = path.resolve(
    process.cwd(),
    "twiggy_genie_v1",
    "intents.json"
  );
  const intents = JSON.parse(
    fs.readFileSync(intentsPath, "utf-8")
  ) as EvalIntent[];

  const { db, pool } = createDb();
  const results: IntentEvalResult[] = [];
  let useHttpState = Boolean(process.env.EVAL_BASE_URL);

  if (!useHttpState) {
    try {
      await db.select().from(users).limit(1);
    } catch {
      useHttpState = true;
    }
  }

  try {
    console.log(
      `Running ${intents.length} intents end-to-end against ${baseUrl} (state mode: ${
        useHttpState ? "remote-postgres-via-api" : "direct-postgres"
      })...`
    );

    for (const intent of intents) {
      const start = Date.now();
      let mcpClient: Awaited<ReturnType<typeof createMCPClient>> | null = null;

      try {
        const tokenRes = await fetch(`${baseUrl}/api/eval/token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            diet: intent.profile.diet,
            allergens: intent.profile.allergens,
            city: intent.profile.city,
            budget: intent.profile.budget,
          }),
        });

        if (!tokenRes.ok) {
          throw new Error(`POST /api/eval/token failed: ${tokenRes.status}`);
        }

        const { token } = (await tokenRes.json()) as { token: string };
        let user: PublicUser | null = null;
        if (useHttpState) {
          const profRes = await fetch(`${baseUrl}/api/profile`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (profRes.ok) {
            const d = (await profRes.json()) as { user: PublicUser };
            user = d.user;
          }
        } else {
          user = await authenticateBearer(`Bearer ${token}`, db);
        }
        if (!user) {
          throw new Error("Failed to authenticate newly created eval token");
        }

        mcpClient = await createMCPClient({
          transport: {
            type: "http",
            url: `${baseUrl}/mcp`,
            headers: { Authorization: `Bearer ${token}` },
          },
        });

        const rawTools = (await mcpClient.tools()) as ToolSet;
        const uiMessages: UIMessage[] = [
          {
            id: `eval-${intent.id}`,
            role: "user",
            parts: [{ type: "text", text: intent.text }],
          },
        ];
        const gatedTools = wrapToolsWithApprovalGate(rawTools, uiMessages);

        const modelId = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
        const gen = await generateText({
          model: google(modelId),
          system: buildGenieSystemPrompt(user),
          messages: [{ role: "user", content: intent.text }],
          tools: gatedTools,
          stopWhen: stepCountIs(10),
        });

        const toolCalls = gen.steps.reduce(
          (sum, step) => sum + step.toolCalls.length,
          0
        );
        const inputTokens = gen.totalUsage.inputTokens ?? 0;
        const outputTokens = gen.totalUsage.outputTokens ?? 0;
        const latencyMs = Date.now() - start;

        const dbState = useHttpState
          ? (await loadUserDbStateViaHttp(baseUrl, token)).dbState
          : await loadUserDbState(user.id, db);
        const { passed, constraintViolations } = evaluateIntentFromDbState(
          intent,
          dbState,
          gen.text
        );

        results.push({
          id: intent.id,
          text: intent.text,
          passed,
          constraintViolations,
          toolCalls,
          latencyMs,
          inputTokens,
          outputTokens,
          estimatedCostUsd: estimateGeminiCostUsd(inputTokens, outputTokens),
        });

        console.log(
          `[${intent.id}/${intents.length}] ${passed ? "PASS" : "FAIL"} | tools=${toolCalls} | ${latencyMs}ms${
            constraintViolations.length > 0
              ? ` | violations=${constraintViolations.join("; ")}`
              : ""
          }`
        );
      } catch (err) {
        const latencyMs = Date.now() - start;
        const msg = err instanceof Error ? err.message : String(err);
        results.push({
          id: intent.id,
          text: intent.text,
          passed: false,
          constraintViolations: [`EXECUTION_ERROR: ${msg}`],
          toolCalls: 0,
          latencyMs,
          inputTokens: 0,
          outputTokens: 0,
          estimatedCostUsd: 0,
        });
        console.log(`[${intent.id}/${intents.length}] ERROR | ${msg}`);
      } finally {
        if (mcpClient) {
          await mcpClient.close().catch(() => {});
        }
      }
    }

    const summary = aggregateEvalResults(results);
    const outPath = path.resolve(process.cwd(), "eval", "results.json");
    fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));

    console.log("\n=== EVAL SUMMARY ===");
    console.log(`Task Success: ${summary.passedCount}/${summary.totalIntents} (${summary.taskSuccessRate}%)`);
    console.log(`Constraint Violations: ${summary.totalConstraintViolations}`);
    console.log(`Avg Tool Calls: ${summary.avgToolCalls}`);
    console.log(`Avg Latency: ${summary.avgLatencyMs} ms`);
    console.log(`Estimated Cost: $${summary.totalEstimatedCostUsd}`);
    console.log(`Saved to: ${outPath}`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Eval failed:", err);
  process.exit(1);
});
