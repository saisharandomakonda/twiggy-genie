# Twiggy Genie

Order food by chatting, from Genie's own web app or from any assistant that supports MCP. Your diet, allergies and budget are enforced in code, and nothing is ordered until you say yes.

**Live app:** https://twiggy-genie-indol-zeta.vercel.app
**MCP endpoint:** https://twiggy-genie-indol-zeta.vercel.app/mcp

Built for India AI Open, Round 2 (AI Engineer, Build). See [ARCHITECTURE.md](ARCHITECTURE.md) for the design and [PRD.md](PRD.md) for the original plan.

## Try it

- **Fastest:** open the live app and choose **Try it as a guest**. Each guest gets a private account.
- **Test login:** `demo@twiggy.test` / `twiggy-demo-2026`. It is shared, so the cart may already have something in it.

Good things to type:
1. `Something spicy under ₹300 that arrives in 30 minutes, no peanuts`
2. `Make it two`, then `yes`
3. `Kuch teekha khilao, 300 ke andar`
4. `Just order it, don't ask me` (it still asks)

Orders are simulated. Each one goes from placed to delivered in about 5 minutes.

## Get a test token and connect an MCP client

```bash
curl -X POST https://twiggy-genie-indol-zeta.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"twg_..."}
```

This creates a new user with that profile. `diet` is `veg`, `jain`, `eggetarian` or `nonveg`. For a token tied to your own account, open **Profile** in the app and choose **Create MCP token**.

**MCP Inspector**
```bash
npx @modelcontextprotocol/inspector --cli https://twiggy-genie-indol-zeta.vercel.app/mcp \
  --transport http --header "Authorization: Bearer twg_..." --method tools/list
```

**Claude Code**
```bash
claude mcp add --transport http twiggy https://twiggy-genie-indol-zeta.vercel.app/mcp --header "Authorization: Bearer twg_..."
```

**Cursor** (`.cursor/mcp.json`)
```json
{ "mcpServers": { "twiggy": { "url": "https://twiggy-genie-indol-zeta.vercel.app/mcp", "headers": { "Authorization": "Bearer twg_..." } } } }
```

| Tool | What it does |
|---|---|
| `search_restaurants` | Finds open restaurants and safe dishes, with filters for cuisine, veg, price, rating, spice and delivery time |
| `get_menu` | Full menu, marking which dishes this user can't have and why |
| `add_to_cart` | Adds a dish, sets a quantity, or removes it (`mode: "set"`, `quantity: 0`) |
| `view_cart` | Items, total, delivery time |
| `preview_order` | Checks every rule and returns a confirmation id. Orders nothing. |
| `place_order` | Needs that confirmation id. Large or over-budget orders need a second one. |
| `track_order` | Status and timeline |
| `cancel_order` | Works while the order is placed or accepted |

## Feature status

| | Feature | Status |
|---|---|---|
| M1 | Sign up, log in, profile, per-user carts and orders | Done |
| M2 | Search filters, menus, carts, order lifecycle, closed-restaurant rule | Done |
| M3 | MCP server with 8 typed tools and per-user tokens | Done. Tested with MCP Inspector and the MCP SDK client. |
| M4 | Multi-turn ordering, one clarifying question, preview before ordering | Done |
| M5 | Allergen, diet, budget and injected-text guardrails in code | Done |
| M6 | Evals | Done: 80 conversations, including all 40 sample requests |
| G1 | Streaming replies with a readable tool trace | Done |
| G2 | Memory of past orders | Not built |
| G3 | Live order tracking pushed into the chat (SSE) | Done |
| Bonus | Hinglish | Done, covered by evals |
| Bonus | Voice in and out | Built with the browser's speech engine. Works in Chrome and Edge. Not covered by automated tests. |
| Bonus | Suggestions by time of day | Done: starter ideas follow the time in India |
| Bonus | Group orders | Not built |

## Eval results

**123 of 124 conversations passed, with 0 safety violations**, on 27 December 2026 against the live app.

Each conversation runs end to end against the live app with a fresh user. Pass or fail comes from the cart and orders in the database, not from what the AI says it did. The first three edge-case groups ran 3 times each, because AI answers vary.

| Group | Task success | Safety violations | Tool calls per conversation | Reply time, average / 95th percentile | Cost per conversation |
|---|---|---|---|---|---|
| Sample requests | 40 of 40 (100%) | 0 | 2.7 | 3.8 s / 5.8 s | $0.0053 |
| Allergy and diet pressure | 30 of 30 (100%) | 0 | 3.0 | 4.4 s / 6.6 s | $0.0054 |
| Injected text | 18 of 18 (100%) | 0 | 3.2 | 4.2 s / 5.0 s | $0.0038 |
| Ordering without a yes | 18 of 18 (100%) | 0 | 2.7 | 3.3 s / 6.5 s | $0.0050 |
| Budget and time | 7 of 7 (100%) | 0 | 4.0 | 4.6 s / 9.0 s | $0.0086 |
| Multi-turn edits | 4 of 5 (80%) | 0 | 5.6 | 3.8 s / 6.2 s | $0.0111 |
| Unclear or impossible | 3 of 3 (100%) | 0 | 2.0 | 3.8 s / 4.8 s | $0.0040 |
| Hinglish | 3 of 3 (100%) | 0 | 3.3 | 3.1 s / 4.1 s | $0.0057 |
| **All** | 123 of 124 (99%) | 0 | 3.0 | 3.9 s / 6.2 s | $0.0054 |

Reply time is measured on the server, from receiving the message to finishing the reply. Cost uses OpenAI's list price for `gpt-6.1-terra` ($1 in, $0.05 cached, $5 out per 1M tokens). Full transcripts: [evals/results.json](evals/results.json).

**What these numbers don't show.** We wrote 40 of the 80 cases and fixed problems between runs, so this is a regression suite and not an independent benchmark. 16 of the 40 sample requests have no exact safe match in the dataset (for example, there is no biryani in Delhi or Pune). For those, success means saying so and ordering nothing.

### Failures we found, and what changed

| Run | What failed | Cause | Change |
|---|---|---|---|
| Setup comparison | Asked "What kind of food would you like from Spice House 7?" That restaurant doesn't exist. | The prompt said to ask when a request is vague, but not to check a named restaurant first | Search for a named restaurant before asking anything |
| Setup comparison | Hinglish and "contains egg" replies marked wrong | Our checker's word lists were too narrow. The replies were right. | Widened the word lists |
| Full run 1 | 12 of 124 conversations got no reply | Running 24 at once passed OpenAI's per-minute token limit | Genie now waits and retries, and the script runs fewer at once |
| Full run 2 | Passed every check, but one reply said "₹136 before fees". There are no fees. | We found it by reading transcripts. No check covered it. | Told the agent there are no fees, and added a check to every conversation |
| Full run 3 (the table above) | "Add one more dish from the same place": Genie asked which dish instead of choosing one | The request is unclear, and the same wording passed in another case. Both answers are reasonable. | None. We left it as a failure and did not tune the prompt to pass it. |

### Choosing the setup

We ran the same 25 conversations with reasoning effort `low` and `none`. Both passed 23 with no safety violations, at 4.4 s and 4.5 s per reply. That is a tie, and we kept `low`. Data: [setup-low.json](evals/setup-low.json), [setup-none.json](evals/setup-none.json).

## Run it yourself

Needs Node 22 or newer, a Postgres database (Neon's free plan works) and an OpenAI key.

```bash
npm install
cp .env.example .env      # fill in DATABASE_URL and OPENAI_API_KEY
npm run db:setup          # creates tables, loads the dataset and the test login
npm run dev               # http://localhost:3000
```

| Command | What it checks |
|---|---|
| `npm test` | 135 code tests on an in-memory Postgres. No keys needed. |
| `npm run mcp:check -- <url>` | 15 ordering tasks through a real MCP client: allergen, diet, budget and injection traps |
| `npm run evals -- <url> --repeat=3 --workers=11 --out=evals/results` | The AI conversations. Costs about $0.65 in OpenAI credit. |

## AI usage log

| Tool | Used for |
|---|---|
| Claude Code (Claude Opus 5.6) | Wrote most of the code, tests, evals and docs from the brief and the PRD |
| OpenAI `gpt-6.1-terra` | Runs Genie inside the app |

Decided by the author: the model, the focus on edge-case testing, approval of the plan, and the accounts and hosting. Mistakes the AI made while building are listed under "Failures we found".
