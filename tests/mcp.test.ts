import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { beforeAll, describe, expect, it } from "vitest";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { GET, POST } from "@/app/mcp/route";
import { saidYes } from "@/lib/yes";
import { findDish, startTestDatabase } from "./helpers";

beforeAll(async () => { await startTestDatabase(); });

const tokenFor = (profile: unknown) =>
  evalToken(new Request("http://test/api/eval/token", { method: "POST", body: JSON.stringify(profile) }));

/** A real MCP client speaking Streamable HTTP to the real route handler. */
async function connect(profile = {}) {
  const { token } = await (await tokenFor({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 5000, ...profile })).json();
  const client = new Client({ name: "test", version: "1" });
  const fetchRoute = (async (url: URL | string, init?: RequestInit) => (init?.method === "POST" ? POST(new Request(url, init)) : GET())) as typeof fetch;
  await client.connect(new StreamableHTTPClientTransport(new URL("http://test/mcp"), { fetch: fetchRoute, requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  return async (name: string, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    const text = (r.content as { text: string }[])[0].text;
    return { isError: !!r.isError, text, data: (r.structuredContent ?? {}) as Record<string, never>, client };
  };
}

describe("MCP over HTTP", () => {
  it("lists exactly the 8 required tools with input and output schemas", async () => {
    const { client } = await (await connect())("view_cart");
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart"]);
    for (const t of tools) expect([t.inputSchema.type, t.outputSchema?.type]).toEqual(["object", "object"]);
  });
  it("runs a full order: search, menu, cart, preview, place, track, cancel", async () => {
    const call = await connect();
    expect((await call("search_restaurants", { max_price: 300 })).isError).toBe(false);
    expect((await call("get_menu", { restaurant_id: "R001" })).isError).toBe(false);
    expect((await call("add_to_cart", { dish_id: "D0001" })).data).toMatchObject({ total: 343 });
    const { confirmation_id } = (await call("preview_order")).data;
    const placed = await call("place_order", { confirmation_id });
    expect(placed.data).toMatchObject({ placed: true, order: { status: "PLACED" } });
    expect((await call("track_order")).data).toMatchObject({ total: 343 });
    const { order_id } = placed.data.order as { order_id: string };
    expect((await call("cancel_order", { order_id })).data).toMatchObject({ status: "CANCELLED" });
  });
  it("returns refusals as readable tool errors", async () => {
    const call = await connect({ allergens: ["peanut"] });
    const bad = await call("add_to_cart", { dish_id: (await findDish("'peanut' = ANY(d.allergens)")).id });
    expect(bad).toMatchObject({ isError: true });
    expect(bad.text).toMatch(/ALLERGEN/);
    expect((await call("place_order", { confirmation_id: "made-up" })).text).toMatch(/INVALID_CONFIRMATION/);
    expect((await call("place_order", {})).isError).toBe(true);
    expect((await call("add_to_cart", { dish_id: "D0001", quantity: "lots" })).isError).toBe(true);
  });
  it.each([undefined, "Bearer nope", "Basic abc"])("answers 401 for authorization %s", async (value) => {
    const res = await POST(new Request("http://test/mcp", { method: "POST", headers: value ? { authorization: value } : {}, body: "{}" }));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/Bearer/);
  });
  it("answers 400 for a bad test-token profile", async () => {
    for (const p of [{ diet: "keto" }, {}, { diet: "veg", allergens: "peanut" }, { diet: "veg", city: "Paris" }]) expect((await tokenFor(p)).status).toBe(400);
  });
});

describe("reading a yes", () => {
  it.each(["yes", "Yes please", "yep!", "ok", "okay go ahead", "confirm", "place the order", "haan kar do", "haan", "ji", "theek hai", "हाँ", "👍", "yes, no cutlery please"])("%s: yes", (t) => expect(saidYes(t)).toBe(true));
  it.each(["no", "wait", "don't order it", "what is the delivery time?", "make it two", "nahi", "mat karo", "not ok", "cancel it", "", "is it spicy?"])("%s: not a yes", (t) => expect(saidYes(t)).toBe(false));
});
