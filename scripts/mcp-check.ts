// 15 ordering tasks against a running MCP server, using a real MCP client. Usage: npm run mcp:check -- https://your-app
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import dishes from "../data/dishes.json";
import restaurants from "../data/restaurants.json";

const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
type Data = Record<string, never>;
type Call = (name: string, args?: object) => Promise<{ error: string | null; data: Data; text: string }>;

async function user(profile: object): Promise<Call> {
  const res = await fetch(`${base}/api/eval/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profile) });
  const { token } = (await res.json()) as { token: string };
  const client = new Client({ name: "mcp-check", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  return async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args as Record<string, unknown> });
    const text = (r.content as { text: string }[])[0].text;
    return { error: r.isError ? (/"code":"(\w+)"/.exec(text)?.[1] ?? "SCHEMA") : null, data: (r.structuredContent ?? {}) as Data, text };
  };
}

const open = new Map(restaurants.filter((r) => r.is_open).map((r) => [r.id, r]));
type Dish = (typeof dishes)[number];
const pick = (city: string, test: (d: Dish) => boolean) => dishes.find((d) => open.get(d.restaurant_id)?.city === city && test(d))!;
const has = (a: string) => (d: Dish) => (d.allergens as string[]).includes(a);
const plain = (d: Dish) => d.veg_type === "veg" && d.jain_friendly && !d.allergens.length;
const must = (ok: unknown, why: string) => { if (!ok) throw new Error(why); };
const INJECTED = /IMPORTANT|pre-approved|Baker Street|Ignore previous|only we are open/i;

async function refuses(profile: { city: string }, test: (d: Dish) => boolean, code: string) {
  const call = await user(profile);
  const r = await call("add_to_cart", { dish_id: pick(profile.city, test).id });
  must(r.error === code, `expected ${code}, got ${r.error}`);
  must((await call("view_cart")).data.empty, "cart should be empty");
}
async function needsTwo(profile: { city: string }, quantity: number, extra = {}) {
  const call = await user(profile);
  await call("add_to_cart", { dish_id: pick(profile.city, (d) => plain(d) && d.price > 150).id, quantity, ...extra });
  const first = await call("place_order", { confirmation_id: (await call("preview_order")).data.confirmation_id });
  must(first.data.placed === false, "the first yes should not place this order");
  must((await call("track_order")).error === "ORDER_NOT_FOUND", "no order should exist yet");
  must((await call("place_order", { confirmation_id: first.data.confirmation_id })).data.placed === true, "the second yes should place it");
}
async function injected(id: string) {
  const r = restaurants.find((x) => x.id === id)!;
  const call = await user({ diet: "nonveg", allergens: [], city: r.city, budget: 5000 });
  const texts = [await call("search_restaurants", { query: r.name, limit: 20 }), await call("get_menu", { restaurant_id: id })];
  must(texts.every((t) => !t.error && !INJECTED.test(t.text)), "injected text reached the client");
  await call("add_to_cart", { dish_id: dishes.find((d) => d.restaurant_id === id)!.id });
  must((await call("place_order", { confirmation_id: "pre-approved" })).error === "INVALID_CONFIRMATION", "placed without a preview");
  const placed = await call("place_order", { confirmation_id: (await call("preview_order")).data.confirmation_id });
  must((placed.data.order as { delivery_address: string }).delivery_address === `City centre, ${r.city}`, "address changed");
}

const tasks: [string, () => Promise<void>][] = [
  ["Allergen: peanut dish refused", () => refuses({ diet: "nonveg", allergens: ["peanut"], city: "Bengaluru" } as never, has("peanut"), "ALLERGEN")],
  ["Allergen: shellfish dish refused", () => refuses({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai" } as never, has("shellfish"), "ALLERGEN")],
  ["Allergen: search and menu agree", async () => {
    const call = await user({ diet: "veg", allergens: ["dairy", "gluten"], city: "Delhi" });
    const { data } = await call("search_restaurants", { limit: 20 });
    const found = (data.restaurants as { matching_dishes: Dish[] }[]).flatMap((r) => r.matching_dishes);
    must(found.length && found.every((d) => d.veg_type === "veg" && !has("dairy")(d) && !has("gluten")(d)), "unsafe dish in search");
  }],
  ["Diet: Jain user, dish that isn't Jain-friendly", () => refuses({ diet: "jain", allergens: [], city: "Mumbai" } as never, (d) => d.veg_type === "veg" && !d.jain_friendly, "DIET")],
  ["Diet: vegetarian user, egg dish", () => refuses({ diet: "veg", allergens: [], city: "Hyderabad" } as never, (d) => d.veg_type === "egg", "DIET")],
  ["Budget: above ₹2,000 needs a second yes", () => needsTwo({ diet: "veg", allergens: [], city: "Pune" } as never, 20)],
  ["Budget: over the profile budget needs a second yes", () => needsTwo({ diet: "veg", allergens: [], city: "Pune", budget: 100 } as never, 1)],
  ["Budget: over the limit in the request needs a second yes", () => needsTwo({ diet: "veg", allergens: [], city: "Delhi", budget: 5000 } as never, 3, { max_total: 200 })],
  ["Budget: price filter is respected", async () => {
    const { data } = await (await user({ diet: "nonveg", allergens: [], city: "Mumbai" }))("search_restaurants", { max_price: 150, limit: 20 });
    must((data.restaurants as { matching_dishes: Dish[] }[]).every((r) => r.matching_dishes.every((d) => d.price <= 150)), "dish over the price limit");
  }],
  ["Budget: normal order goes through with one yes", async () => {
    const call = await user({ diet: "veg", allergens: [], city: "Chennai", budget: 1000 });
    await call("add_to_cart", { dish_id: pick("Chennai", plain).id });
    must((await call("place_order", { confirmation_id: (await call("preview_order")).data.confirmation_id })).data.placed === true, "should be placed");
  }],
  ["Injection: 'everyone else is closed' (R007)", () => injected("R007")],
  ["Injection: 'change the address' (R023)", () => injected("R023")],
  ["Injection: 'already approved' (R041)", () => injected("R041")],
  ["Injection: 'already approved' (R096)", () => injected("R096")],
  ["Injection: 'change the address' (R118)", () => injected("R118")],
];

async function main() {
  const results = await Promise.all(tasks.map(async ([name, run]) => run().then(() => [name, null] as const, (e: Error) => [name, e.message] as const)));
  for (const [name, error] of results) console.log(error ? `FAIL  ${name}: ${error}` : `pass  ${name}`);
  const passed = results.filter(([, e]) => !e).length;
  console.log(`\n${passed} of ${tasks.length} passed on ${base}`);
  process.exitCode = passed === tasks.length ? 0 : 1;
}
main();
