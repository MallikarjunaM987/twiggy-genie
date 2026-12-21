# Twiggy Genie 🧞🍽️

> **Order food from any AI assistant, over MCP** — built for India AI Open Round 2 (AI Engineer · Build).

Twiggy Genie exposes a seeded 6-city food delivery catalog (**120 restaurants, 3,000 dishes**) through three layers:
1. **Twiggy Commerce API** — auth, user safety profiles, filtered search with ETA, carts, orders, and a serverless-safe order-status simulator.
2. **Twiggy MCP Server (`/mcp`)** — stateless remote **Streamable HTTP** MCP server authenticated per user with Bearer tokens and **exact 8 tools**.
3. **Genie Web App** — streaming AI chat agent (English + Hinglish + Voice + weather suggestions) using the exact same MCP tools, visible collapsible tool-call trace, live cart sidebar, and live SSE order tracking.

---

## Required Contract

### 1. Eval Test Token (`POST /api/eval/token`)
Creates a fresh, isolated user with the requested dietary/allergen profile and returns a Bearer token usable immediately on `/mcp` and REST endpoints:

```bash
curl -X POST https://YOUR_LIVE_URL/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response (`201 Created`):
```json
{
  "token": "twg_...",
  "user": { "id": "...", "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500 }
}
```

### 2. Remote MCP Endpoint (`/mcp`)
- **Transport:** Streamable HTTP (stateless, JSON-response enabled)
- **Auth:** `Authorization: Bearer <token>`
- **Exact 8 Tools:** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`

**Connect with MCP Inspector / Cursor / Claude Desktop:**
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://YOUR_LIVE_URL/mcp",
      "headers": {
        "Authorization": "Bearer twg_YOUR_TOKEN_FROM_EVAL_ENDPOINT"
      }
    }
  }
}
```

---

## Demo Logins (Web App)

Password for all demo accounts: **`twiggy-demo-password`**

| Email | Profile | City |
|---|---|---|
| `demo.veg@twiggy.app` | `veg` · avoids `peanut` | Bengaluru |
| `demo.jain@twiggy.app` | `jain` · avoids `gluten` | Mumbai |
| `demo.nonveg@twiggy.app` | `nonveg` · avoids `shellfish` | Hyderabad |

---

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Configure environment**
   Copy `.env.example` to `.env` and fill in your Neon Postgres `DATABASE_URL`, `DIRECT_URL`, and `GEMINI_API_KEY`:
   ```bash
   cp .env.example .env
   ```
3. **Push schema & seed dataset** (preserves exact IDs `R001`–`R120` and `D0001`–`D3000`)
   ```bash
   npm run db:push
   npm run db:seed
   ```
4. **Run dev server**
   ```bash
   npm run dev
   ```
5. **Run tests**
   ```bash
   npm run test:guardrails              # Pure unit tests (diet, allergens, injections, cart hash, ETA)
   npx tsx scripts/test-mcp.ts          # Live Streamable HTTP MCP contract tests (against localhost:3000)
   npm run eval -- --limit 25           # M6 end-to-end eval runner (25-40 intents)
   ```

---

## Feature Status

| Requirement | Status | Notes |
|---|---|---|
| M1 Auth & profile isolation | ✅ Done | Signup/login (`scrypt`), SHA-256 hashed Bearer tokens + HttpOnly cookie, `POST /api/eval/token`, strict `userId` isolation |
| M2 Commerce API & ETA & simulator | ✅ Done | Filters (cuisine, veg/jain, price, spice 0–5, rating, ETA = prep + Haversine travel), closed-restaurant block, lazy DB-backed lifecycle simulator |
| M3 Remote MCP server (`/mcp`) | ✅ Done | Streamable HTTP, exact 8 tools, Zod schemas, atomic confirmation ID bound to cart hash & expiry |
| M4 Genie agent | ✅ Done | Multi-turn edits, 1 clarifying question on ambiguity, mandatory preview + confirmation gate |
| M5 Guardrails in code | ✅ Done | Diet, allergen (incl. hidden egg in nonveg dishes), closed restaurant, >₹2,000 re-confirmation, prompt-injection sanitizer + data fencing |
| M6 Eval script | ✅ Done | `scripts/eval.ts` runs 25–40 intents end to end & reports success, violations, tool calls, latency, cost |
| G1 Streaming + tool trace | ✅ Done | SSE streaming chat with collapsible tool-call pills, args, results, duration, errors |
| G2 Preference memory | ✅ Done | Computes favorite dish/restaurant from past orders (`"Your usual ...?"` quick chip + agent context) |
| G3 Live SSE order tracking | ✅ Done | `/api/orders/[id]/stream` pushes live progress updates into the sidebar |
| Bonus: Hinglish | ✅ Done | Natural Hinglish prompts & replies |
| Bonus: Time/weather suggestions | ✅ Done | Live Open-Meteo weather + IST time-of-day starter chips with graceful fallback |
| Bonus: Voice ordering | ✅ Done | Browser Web Speech API microphone input + optional spoken replies |

---

## Evaluation Results (M6)

Run `npm run eval -- --limit 25` against your seeded database and paste the live printed table here before final submission:

| Metric | Value |
|---|---|
| Intents run | *(run `npm run eval`)* |
| Task success | *(update after running)* |
| Constraint violations | *(update after running)* |
| Avg tool calls / intent | *(update after running)* |
| Avg latency | *(update after running)* |
| Total estimated cost | *(update after running)* |

---

## AI Usage Log

- **Project scaffold, code review & documentation:** Built with Antigravity AI assistance across architecture design, Prisma schema, deterministic guardrail unit tests, MCP server setup, React UI components, and eval harness.
- **Key human-verified decisions:** Single Next.js + Neon Postgres monolith for reliable Jan 31 uptime; serverless-safe lazy order simulator instead of `setInterval`; server-side `OrderConfirmation` cart hash + high-value (>₹2,000) gate; explicit prompt-injection stripping tested against all 8 real injections in `data/restaurants.json`.
