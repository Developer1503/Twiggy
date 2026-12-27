# Twiggy Genie — Architecture

## 1. System Diagram

```mermaid
flowchart LR
    UI["Genie Web UI<br/>(app/components/GenieApp.tsx)"] -->|"Streaming Chat<br/>Bearer Token"| CHAT["POST /api/chat<br/>Vercel AI SDK + Gemini"]
    UI -->|"REST Calls<br/>Auth / Cart / Orders"| REST["REST API Routes<br/>(/api/*)"]
    CHAT -->|"Code Approval Gate<br/>(wrapToolsWithApprovalGate)"| MCP_CLIENT["MCP HTTP Client"]
    MCP_CLIENT -->|"Streamable HTTP<br/>Bearer Auth"| MCP["MCP Server (/mcp)<br/>8 Zod-4 Typed Tools"]
    EXT["External MCP Clients"] -->|"Bearer Token"| MCP
    REST --> COMMERCE["lib/commerce/<br/>(Single Source of Truth)"]
    MCP --> COMMERCE
    COMMERCE --> DB[("Neon Postgres<br/>Drizzle ORM")]
```

---

## 2. Single Source of Truth (`lib/commerce`)

All business rules live in [`lib/commerce/`](lib/commerce/index.ts). REST routes (`app/api/*`), the MCP server (`lib/mcp/server.ts`), and Genie (`lib/genie/*`) delegate to `lib/commerce/` and never duplicate its rules.

- **Auth & Identity** (`lib/auth.ts`): Passwords use salted `crypto.scryptSync` with `timingSafeEqual`. Bearer tokens are 32-byte random hex strings stored as SHA-256 hashes in `auth_tokens`. Every cart, preview, and order belongs to one `userId`.
- **Delivery ETA** (`lib/commerce/eta.ts`): `prep_minutes` + Haversine travel time assuming **25 km/h** average urban delivery speed + a **2-minute** pickup/handoff buffer.
- **Order Lifecycle** (`lib/commerce/orders.ts`): Derived statelessly from `placedAt` and `cancelledAt` with no background worker:
  - `< 1m`: `PLACED`
  - `1m – 3m`: `ACCEPTED`
  - `3m – 12m`: `PREPARING`
  - `12m – 25m`: `OUT_FOR_DELIVERY`
  - `>= 25m`: `DELIVERED`
  - Cancellation is permitted only in `PLACED` or `ACCEPTED`.

---

## 3. Data Model (`db/schema.ts`)

| Table | Key Columns | Purpose |
| :--- | :--- | :--- |
| `users` | `id`, `email`, `password_hash`, `address`, `city`, `lat`, `lng`, `diet`, `allergens`, `default_budget` | Stores user profile, delivery coordinates, dietary preference (`veg`, `jain`, `eggetarian`, `nonveg`), and avoided allergens. |
| `auth_tokens` | `id`, `user_id` (FK), `token_hash` (unique), `expires_at` | Stores SHA-256 hashed bearer tokens for REST and `/mcp` authentication. |
| `restaurants` | `id` (`R001`–`R120`), `name`, `city`, `cuisine`, `description`, `lat`, `lng`, `rating`, `open_hours`, `is_open`, `price_band` | 120 seeded restaurants across 6 cities; `is_open: false` blocks ordering. |
| `dishes` | `id` (`D0001`–`D3000`), `restaurant_id` (FK), `name`, `veg_type`, `jain_friendly`, `spice_level`, `allergens`, `price`, `prep_minutes`, `rating` | 3,000 seeded dishes; nullable `allergens` ensures missing allergen data is blocked in code. |
| `carts` | `id`, `user_id` (unique FK), `restaurant_id` (FK) | Enforces at most one active restaurant per user cart. |
| `cart_items` | `id`, `cart_id` (FK), `dish_id` (FK), `quantity` | Unique `(cart_id, dish_id)` line items for the active cart. |
| `order_previews` | `id` (confirmation ID), `user_id` (FK), `restaurant_id`, `cart_snapshot`, `cart_hash`, `total_amount`, `delivery_address`, `expires_at`, `consumed_at` | 5-minute single-use checkout snapshot bound to user, cart, total, address, diet, and allergens. |
| `orders` | `id`, `user_id` (FK), `restaurant_id`, `preview_id` (unique FK), `total_amount`, `delivery_address`, `estimated_minutes`, `placed_at`, `cancelled_at` | Immutable order record; status is derived from `placed_at` and `cancelled_at`. |
| `order_items` | `id`, `order_id` (FK), `dish_id`, `dish_name`, `quantity`, `unit_price` | Historical line-item snapshot at order placement time. |

---

## 4. Exact Endpoints & MCP Tool Names

### HTTP Endpoints
- **Auth & Profile**: `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/profile`, `PATCH /api/profile`, `POST /api/eval/token`
- **Commerce**: `GET /api/restaurants`, `GET /api/restaurants/[id]/menu`, `GET /api/cart`, `POST /api/cart`, `PATCH /api/cart`, `DELETE /api/cart`, `POST /api/orders/preview`, `GET /api/orders`, `POST /api/orders`, `GET /api/orders/[id]`, `POST /api/orders/[id]/cancel`
- **Genie & Health**: `POST /api/chat`, `GET /api/health`
- **MCP**: `POST /mcp`, `GET /mcp`, `DELETE /mcp`

### MCP Tools (`/mcp`)
1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

---

## 5. Why Confirmation Lives in Code (Not Only in Prompts)

Prompt instructions alone are probabilistic and vulnerable to multi-step tool-calling loops or prompt injection. Twiggy Genie enforces checkout safety at **two** deterministic code layers:

1. **Database-Backed Atomic Previews (`lib/commerce/checkout.ts`)**:
   - `preview_order` snapshots the user's cart, total, delivery address, diet, and allergens into `order_previews` with a canonical SHA-256 `cartHash` and a **5-minute** expiry.
   - `place_order` verifies ownership, expiry, and `cartHash` equality (rejecting if the cart or user profile changed), enforces `confirmedTotal === totalAmount` when `totalAmount > 2000`, and atomically consumes the preview inside a Postgres transaction:
     ```sql
     UPDATE order_previews
     SET consumed_at = NOW()
     WHERE id = $1 AND consumed_at IS NULL
     RETURNING id;
     ```
2. **Application-Code Approval Gate (`lib/genie/approval.ts`)**:
   - `wrapToolsWithApprovalGate` wraps `place_order` before passing MCP tools to Gemini (`streamText` / `generateText`).
   - It inspects `UIMessage[]` and **blocks** `place_order` unless a `preview_order` result exists in an earlier assistant message, matches `previewId`, and a **later** user message explicitly approves it (without edit/cancellation keywords).
   - If `totalAmount > ₹2,000`, it blocks `place_order` until a second explicit confirmation of the exact total is received and `confirmedTotal === totalAmount`.

---

## 6. How Genie Decides to Ask vs. Act

- **Ask (Exactly 1 Clarifying Question)**: When ambiguity would change the order (e.g., `"something nice"` with no cuisine/dish/constraint, or `"make it two"` with an empty cart), Genie asks one concise question and waits without mutating the cart.
- **Act Immediately**: When intent is actionable within the user's profile constraints, Genie chains `search_restaurants` → `get_menu` → `add_to_cart` → `preview_order`, then stops and presents the preview for user confirmation.
- **Refuse & Offer Safe Alternatives**: When a request conflicts with the user's diet or allergens, `lib/commerce/guardrails.ts` blocks the dish in code and Genie explains the conflict and offers safe alternatives.
- **Untrusted Data Isolation**: `searchRestaurants` and `getMenu` omit `restaurant.description` from tool outputs, and Genie's system prompt treats all restaurant/dish text as untrusted data.

---

## 7. Key Trade-offs

| Decision | Chosen Approach | Trade-off |
| :--- | :--- | :--- |
| **MCP Transport** | Stateless `WebStandardStreamableHTTPServerTransport` (`sessionIdGenerator: undefined`, `enableJsonResponse: true`) | Works cleanly on Vercel serverless without sticky sessions or Redis; trades away server-initiated push notifications over SSE. |
| **Order Progression** | Elapsed-time derivation from `placed_at` (`deriveOrderStatus`) | Zero background workers or cron jobs needed; status transitions are deterministic and instant, but cannot reflect external kitchen delays. |
| **Travel ETA** | Haversine distance at **25 km/h** + 2-minute pickup buffer | Fast, deterministic, and zero external API cost/latency; less accurate than live traffic routing APIs. |
| **Neon Driver** | `@neondatabase/serverless` `Pool` (`drizzle-orm/neon-serverless`) | Enables interactive SQL transactions for atomic `order_previews` consumption; requires WebSocket support in Node/serverless runtimes. |
| **Checkout Confirmation** | Code-enforced `cartHash` + `wrapToolsWithApprovalGate` | Guarantees no unapproved or stale orders even if the LLM hallucinates; requires at least one extra user turn before `place_order` can execute. |
