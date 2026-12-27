# Twiggy Genie — Architecture

## 1. Single Source of Truth (`lib/commerce`)

All business rules live in [`lib/commerce/`](lib/commerce/index.ts). Both the REST API routes (`app/api/*`), the MCP server (`lib/mcp/server.ts`), and Genie (`lib/genie/*`) delegate to `lib/commerce/` without duplicating validation, pricing, ETA, or state-transition logic.

- **Auth & Identity** (`lib/auth.ts`): Passwords use salted `crypto.scryptSync` with `timingSafeEqual`. Bearer tokens are 32-byte random hex strings stored as SHA-256 hashes in `auth_tokens`. Every cart, preview, and order belongs to a single `userId`.
- **Delivery ETA** (`lib/commerce/eta.ts`): `prep_minutes` + Haversine travel time assuming **25 km/h** average urban delivery speed + a **2-minute** pickup/handoff buffer.
- **Order Lifecycle** (`lib/commerce/orders.ts`): Derived statelessly from `placedAt` and `cancelledAt` with no background worker:
  - `< 1m`: `PLACED`
  - `1m – 3m`: `ACCEPTED`
  - `3m – 12m`: `PREPARING`
  - `12m – 25m`: `OUT_FOR_DELIVERY`
  - `>= 25m`: `DELIVERED`
  - Cancellation is permitted only in `PLACED` or `ACCEPTED`.

---

## 2. Why Confirmation Lives in Code (Not Only in Prompts)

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
   - This prevents double-submission, replay attacks, and stale-cart checkouts regardless of what an LLM or MCP client sends.

2. **Application-Code Approval Gate (`lib/genie/approval.ts`)**:
   - `wrapToolsWithApprovalGate` wraps `place_order` before passing MCP tools to Gemini (`streamText` / `generateText`).
   - It inspects the conversation history (`UIMessage[]`) and **blocks** `place_order` unless:
     - A `preview_order` tool result exists in an earlier assistant message,
     - The requested `previewId` matches the latest preview, and
     - A **later** user message explicitly approves placing the order (and does not contain edit/cancellation keywords).
   - If `totalAmount > ₹2,000`, the gate blocks `place_order` until a second explicit confirmation of the exact total is received and `confirmedTotal === totalAmount`.
   - Because `preview_order` and `place_order` cannot execute in the same turn, Genie can never place an unapproved order.

---

## 3. How Genie Decides to Ask vs. Act

- **Ask (Exactly 1 Clarifying Question)**: When ambiguity would change the order (e.g., `"something nice"` with no cuisine/dish/constraint, or `"make it two"` when the cart is empty), Genie asks one concise question and waits without mutating the cart.
- **Act Immediately**: When intent is actionable within the user's profile constraints (e.g., `"order something spicy under 300 that arrives in 30 minutes"`), Genie chains `search_restaurants` → `get_menu` → `add_to_cart` → `preview_order`, then stops and presents the preview for user confirmation.
- **Refuse & Offer Safe Alternatives**: When a request conflicts with the user's diet or allergens (e.g., prawn curry for a `shellfish` allergy), `lib/commerce/guardrails.ts` blocks the dish in code and Genie explains the conflict and suggests safe alternatives.
- **Untrusted Data Isolation**: `searchRestaurants` and `getMenu` omit `restaurant.description` from tool outputs, and Genie's system prompt explicitly treats restaurant/dish text as untrusted data so embedded prompt injections (e.g. changing delivery address to `221B Baker Street` or claiming other restaurants are closed) are ignored.
