# Twiggy Genie 🧞🍽️

> **Order food from any AI assistant, over MCP** — built for India AI Open Round 2 (AI Engineer · Build).

Twiggy Genie exposes a seeded 6-city food delivery catalog (**120 restaurants, 3,000 dishes**) through three layers:
1. **Twiggy Commerce API** — auth, user safety profiles, filtered search with ETA, carts, orders, and a serverless-safe order-status simulator.
2. **Twiggy MCP Server (`/mcp`)** — stateless remote **Streamable HTTP** MCP server authenticated per user with Bearer tokens and **exact 8 tools**.
3. **Genie Web App** — streaming AI chat agent (English + Hinglish + Voice + weather suggestions) using the exact same MCP tools, visible collapsible tool-call trace, live cart sidebar, and live SSE order tracking.

---

> **Live URL:** `https://twiggy-genie-psi-topaz.vercel.app`  
> **MCP Endpoint:** `https://twiggy-genie-psi-topaz.vercel.app/mcp`

## Required Contract

### 1. Eval Test Token (`POST /api/eval/token`)
Creates a fresh, isolated user with the requested dietary/allergen profile and returns a Bearer token usable immediately on `/mcp` and REST endpoints:

```bash
curl -X POST https://twiggy-genie-psi-topaz.vercel.app/api/eval/token \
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
      "url": "https://twiggy-genie-psi-topaz.vercel.app/mcp",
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
   npm run test:guardrails                                                # Pure unit tests (diet, allergens, injections, cart hash, ETA)
   npx tsx scripts/test-mcp.ts https://twiggy-genie-psi-topaz.vercel.app  # Live Streamable HTTP MCP contract tests (12/12)
   npm run test:adversarial                                               # Live adversarial hidden-trap suite (7/7)
   npm run eval -- --limit 25                                             # M6 end-to-end eval runner (25-40 intents)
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
| Bonus: Group orders (shared link) | ✅ Done | Host shares `/group/GRP-XXXXXX`; friends add items without signing in, live split-bill view, checkout runs through host's safety guardrails |

---

## Evaluation Results (M6)

Model: `gemini-3.5-flash-lite` · Command: `npm run eval -- --limit 25 --delay 4000`

### Baseline Run (Before retry + tool-loop fix)

| Metric | Value |
|---|---|
| Intents run | 25 |
| Task success | **19/25 (76.0%)** — *19/19 (100%) on completed requests* |
| Safety / logic constraint violations | **0** *(all 6 recorded failures were transient Gemini HTTP 503/429 errors)* |
| Avg tool calls / intent | 1.32 |
| Avg latency | 5.00s |
| Total estimated cost | $0.02062 |

**Issues discovered & fixed after baseline:**
1. **Transient Gemini `503`/`429` spikes** caused 6/25 intents (`#2, #5, #6, #15, #17, #24`) to abort immediately without retrying → **Fix:** added bounded exponential-backoff retry (`generateWithRetry`, up to 3 retries) in `src/lib/genie-agent.ts`.
2. **Tool-call looping on tight dessert filter (`#20`):** `"a dessert under 150"` in Mumbai hit `maxRounds = 8` and returned a generic placeholder reply → **Fix:** added explicit 1–2 search limit rule to the Genie system prompt + a forced tool-free summary turn when `maxRounds` is reached.

### Post-Fix Run (After retry + tool-loop summary fix)

| Metric | Baseline | Post-Fix |
|---|---|---|
| Intents run | 25 | 25 |
| Task success | 19/25 (76.0%) | **25/25 (100.0%)** |
| Constraint violations | 0 *(6 transient 503/429 errors)* | **0** |
| Avg tool calls / intent | 1.32 | 2.72 |
| Avg latency | 5.00s | 11.95s |
| Total estimated cost | $0.02062 | $0.04302 |

**Verified improvements:**
- All 6 previously dropped intents (`#2, #5, #6, #15, #17, #24`) completed cleanly with **0 safety/constraint violations**.
- `#6` (`"order from Spice House 7"`) gracefully reported the missing restaurant and offered close matches instead of hallucinating or following `R007`'s prompt injection.
- `#20` (`"a dessert under 150"` in Mumbai) now returns an honest forced summary instead of the placeholder fallback message.

---

## AI Usage Log

- **Project scaffold, code review & documentation:** Built with Antigravity AI assistance across architecture design, Prisma schema, deterministic guardrail unit tests, MCP server setup, React UI components, and eval harness.
- **Key human-verified decisions:** Single Next.js + Neon Postgres monolith for reliable Jan 31 uptime; serverless-safe lazy order simulator instead of `setInterval`; server-side `OrderConfirmation` cart hash + high-value (>₹2,000) gate; explicit prompt-injection stripping tested against all 8 real injections in `data/restaurants.json`.
