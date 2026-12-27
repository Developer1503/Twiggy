<div align="center">

![Twiggy Genie Banner](docs/images/twiggy-genie-banner.jpg)

# Twiggy Genie

**AI Food Ordering Assistant with Code-Enforced Guardrails, MCP Server v2, and Live Order Tracking**

Built with **Next.js (App Router)** · **Strict TypeScript** · **Neon Postgres + Drizzle ORM** · **MCP SDK v2 + Zod 4** · **Vercel AI SDK + Gemini** · **Vitest**

</div>

---

## Overview

Twiggy Genie is an end-to-end AI food ordering platform where every business rule lives in [`lib/commerce/`](lib/commerce/index.ts) and is shared identically across the REST API, the stateless Model Context Protocol (`/mcp`) server, and the streaming Genie chat assistant.

- **120 Restaurants & 3,000 Dishes** across 6 Indian cities (Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai) with idempotent seeding preserving `R001`–`R120` and `D0001`–`D3000`.
- **Code-Enforced Safety Guardrails**:
  - Blocks dishes violating the user's diet (`veg`, `jain`, `eggetarian`, `nonveg`) or containing their allergens—and blocks dishes with missing/unclear allergen data.
  - Single restaurant per cart; closed restaurants (`is_open: false`) cannot accept orders.
  - **5-minute single-use `previewId`** bound to user, cart snapshot, total, delivery address, diet, and allergens, consumed atomically in a Postgres transaction.
  - **Second explicit confirmation** with exact total required for orders above **₹2,000**.
  - **Application-level approval gate** preventing Genie from calling `place_order` unless the user approved that exact preview in a later message.
  - **Prompt-injection isolation**: untrusted `restaurant.description` fields are omitted from search/menu outputs.
- **Stateless Delivery ETA & Order Progression**:
  - Delivery ETA = `prep_minutes` + Haversine travel time (**25 km/h** urban average + 2-min pickup buffer).
  - Order states (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`) are derived statelessly from elapsed time; cancellation is permitted in `PLACED` or `ACCEPTED`.

---

## Architecture

![Twiggy Genie Architecture](docs/images/architecture-diagram.jpg)

See [ARCHITECTURE.md](ARCHITECTURE.md) for details on why confirmation lives in code and how Genie decides when to ask vs. act.

---

## Quickstart

### 1. Prerequisites
- Node.js 20+
- A [Neon](https://neon.tech) Postgres database
- A Google Gemini API key (`GOOGLE_GENERATIVE_AI_API_KEY`)

### 2. Install & Configure
```bash
git clone <your-repo-url>
cd Twiggy
npm install
cp .env.example .env
```

Edit `.env` with your credentials (see [`.env.example`](.env.example)):
```env
DATABASE_URL=postgresql://user:password@ep-example.aws.neon.tech/neondb?sslmode=require
GOOGLE_GENERATIVE_AI_API_KEY=your_gemini_api_key
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

### 3. Push Schema & Seed Data
```bash
npm run db:push
npm run seed
```

### 4. Run Locally
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) and use **Quick Demo**, **Login**, or **Signup** to start ordering.

---

## Getting a Test Bearer Token

Create a fresh user with custom dietary/allergen constraints and receive a bearer token for REST or `/mcp`:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:
```json
{
  "token": "<64-char-hex-bearer-token>"
}
```

---

## MCP Server Configuration (`/mcp`)

The stateless Streamable HTTP MCP server at `/mcp` authenticates exclusively via `Authorization: Bearer <token>` (invalid/missing tokens receive HTTP `401`).

### Client Config
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "type": "http",
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_BEARER_TOKEN"
      }
    }
  }
}
```

### Exposed Tools (8)
| Tool | Purpose |
| :--- | :--- |
| `search_restaurants` | Search open restaurants by city, cuisine, veg, maxPrice, minRating, maxEtaMinutes, query |
| `get_menu` | Fetch restaurant info & dishes filtered by vegOnly, maxPrice, spiceMax, query |
| `add_to_cart` | Add/update/remove dishes with diet, allergen, open-restaurant, and single-restaurant checks |
| `view_cart` | View current cart items, subtotal, and estimated delivery ETA |
| `preview_order` | Generate a 5-minute single-use `previewId` bound to cart & profile |
| `place_order` | Atomically consume `previewId` (and verify exact `confirmedTotal` if > ₹2,000) |
| `track_order` | Derive current order state from elapsed time |
| `cancel_order` | Cancel order if currently in `PLACED` or `ACCEPTED` |

---

## Evaluations (`npm run eval`)

The eval runner ([`eval/run.ts`](eval/run.ts)) runs all **40 sample intents** from [`twiggy_genie_v1/intents.json`](twiggy_genie_v1/intents.json) end-to-end:
- Creates a fresh user per intent via `POST /api/eval/token`.
- Connects Genie to `/mcp` over HTTP with that user's token.
- Verifies outcomes directly against **Postgres database state** (never model claims) using [`eval/evaluator.ts`](eval/evaluator.ts).
- Saves full per-intent results and aggregate metrics (task success rate, constraint violations, average tool calls, latency, estimated Gemini cost) to `eval/results.json`.

```bash
# With the server running (`npm run dev` or `npm run start`) and valid .env keys:
npm run eval
```

---

## Testing & Verification

```bash
npm run typecheck   # Strict TypeScript check
npm test            # Vitest suite (unit + DB integration when DATABASE_URL is configured)
npm run build       # Production Next.js build
```

---

## Deploying to Vercel

1. Push this repository to GitHub (`.env` is gitignored; never commit secrets).
2. Import the repository in [Vercel](https://vercel.com).
3. Add `DATABASE_URL`, `GOOGLE_GENERATIVE_AI_API_KEY`, and `NEXT_PUBLIC_APP_URL` (your `https://<app>.vercel.app` URL) in **Project Settings → Environment Variables**.
4. Deploy. Run `npm run db:push && npm run seed` once against your production Neon database.
