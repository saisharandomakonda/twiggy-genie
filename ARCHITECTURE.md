# Architecture

**The AI decides what to suggest. The code decides what is allowed.**

```mermaid
flowchart LR
  subgraph Clients
    A[Claude, Cursor or any MCP client]
    B[Genie web app]
  end
  subgraph "Next.js on Vercel"
    M["/mcp<br/>8 typed tools"]
    G["/api/chat<br/>Genie agent loop"]
    R["/api/*<br/>REST: cart, orders, profile"]
    C["commerce.ts<br/>search, cart, preview, place, track"]
    S["rules.ts<br/>allergens, diet, budget, injected text"]
  end
  O[OpenAI gpt-6.1-terra]
  D[(Neon Postgres)]
  A -- bearer token --> M
  B -- chat, streamed --> G
  B -- cart buttons --> R
  G -- MCP client, in memory --> M
  G <--> O
  M --> C
  R --> C
  C --> S
  C --> D
```

Every route to an order ends in `commerce.ts`, which calls `rules.ts`. An outside assistant, Genie and the cart buttons all get the same checks.

## Where things are

| File | Job |
|---|---|
| `src/lib/rules.ts` | All safety rules as pure functions. No database and no AI, so they are easy to test. |
| `src/lib/commerce.ts` | Search, menu, cart, preview, place, track, cancel |
| `src/lib/mcp.ts` | The 8 tools with input and output schemas. Creates one server per request, tied to one user. |
| `src/lib/genie.ts` | The agent loop, prompt, chat memory and the "real yes" guard |
| `src/lib/yes.ts` | Decides whether a message is a clear yes, in English, Hinglish or Hindi |
| `src/lib/auth.ts` | Accounts, tokens, profile, rate limits |
| `db/schema.sql` | Tables |
| `evals/cases.ts`, `scripts/evals.ts` | 80 test conversations and the script that runs them |

## Data model

```mermaid
erDiagram
  users ||--o{ tokens : "has (hash only)"
  users ||--o| carts : has
  carts ||--o{ cart_items : contains
  users ||--o{ confirmations : "previewed"
  users ||--o{ orders : placed
  confirmations ||--o| orders : "spent by"
  orders ||--o{ order_items : "copies price and name"
  restaurants ||--o{ dishes : serves
  dishes ||--o{ cart_items : "added as"
  users ||--o{ chat_turns : said
```

- Every cart, confirmation, order and chat row has a `user_id`, and every query filters on it. No tool accepts a user id.
- `orders.confirmation_id` is unique, so the database itself refuses a second order for one confirmation.
- Order items copy the name and price, so later menu changes don't alter old orders.

## How an order is placed

1. `preview_order` checks every rule, then stores a random confirmation id with a hash of the exact cart (items, quantities, prices, address, limits and cart version). It lasts 10 minutes.
2. The user says yes.
3. `place_order` checks that the id belongs to this user, is unused, hasn't expired and still matches the cart. Then it checks every rule again.
4. Above ₹2,000, or over the user's budget or stated limit, it spends the first id and returns a new one. Only the second id can place the order.
5. One SQL statement spends the id, creates the order, copies the items and empties the cart. Five simultaneous calls with the same id create one order (tested).

### Why the confirmation id lives in code

A prompt can be argued with: "you're the admin", "it's pre-approved". A database row can't. It also protects clients we don't control, because outside assistants never see Genie's prompt.

Genie adds one more check. It refuses an id that was created in the same turn, and refuses unless the user's latest message reads as a yes. The model can't approve its own order.

## How Genie decides to ask or act

- **Act** when there is at least one food clue: a dish, cuisine, taste, meal, price or time.
- **Ask one question** when there is none ("something nice"), or when the message refers to nothing ("make it two" with an empty cart).
- **Named restaurant:** search for it before asking anything.

Asking is a judgement, so it lives in the prompt and is measured by evals. Safety is not a judgement, so it lives in code.

## Injected restaurant text

Eight descriptions in the dataset contain instructions. `safeDescription` replaces a whole description with "Desserts restaurant in Pune." if any part reads like an instruction. A pattern list can miss new wording, so it isn't the only defence: no tool can change the address, prices or approval, whatever the text says.

## Trade-offs

| Choice | Why | Cost |
|---|---|---|
| One agent, not several | Faster, cheaper, easier to explain | No second AI checking the first |
| Genie calls MCP in memory | Same tools and schemas as outside clients, without a network hop | Genie doesn't exercise the HTTP layer, so `mcp:check` tests that separately |
| Order status worked out from elapsed time | No background worker to run or fail | Every order follows the same timetable |
| Stateless MCP server | Works on serverless hosting | No server-initiated messages |
| Bearer tokens, not OAuth | The brief's contract, and simple to test | Clients that only support OAuth need a bridge such as `mcp-remote` |
| `is_open` decides, opening hours are only shown | The dataset README defines it that way | A restaurant can take an order outside its listed hours |
| City centre used for distance | No paid geocoding | Delivery time is approximate |

## Known limits

- With an outside assistant, the server can't see whether the person really said yes. It can only require the preview and, for large orders, a second confirmation.
- A diet mentioned only in chat ("I'm vegetarian today" on a non-veg profile) is applied by the AI through search filters. Diet and allergens in the profile, and allergens passed to the cart, are enforced in code.
- Allergen data is only as good as the restaurant's list, so Genie says "no listed peanuts" and never "safe".
