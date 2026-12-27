import { beforeAll, describe, expect, it } from "vitest";
import { createEvalToken, logIn, signUp, updateProfile, userFromToken } from "@/lib/auth";
import { addToCart, cancelOrder, getMenu, placeOrder, previewOrder, searchRestaurants, trackOrder, viewCart } from "@/lib/commerce";
import { q } from "@/lib/db";
import { etaMinutes } from "@/lib/rules";
import { codeOf, findDish, makeUser, startTestDatabase } from "./helpers";

beforeAll(async () => { await startTestDatabase(); });
const safe = "d.veg_type = 'veg' AND d.allergens = '{}'";
const orders = async (id: string) => (await q<{ n: number }>(`SELECT count(*)::int AS n FROM orders WHERE user_id = $1`, [id]))[0].n;
const ready = async (profile = {}, quantity = 1) => {
  const { user } = await makeUser(profile), dish = await findDish(safe);
  await addToCart(user, { dish_id: dish.id, quantity });
  return { user, dish };
};

describe("accounts", () => {
  const form = { name: "Asha", email: "Asha@example.com", password: "long-password", diet: "veg", city: "Pune" };
  it("signs up, logs in, stores only hashes", async () => {
    const token = await signUp(form);
    expect((await userFromToken(token))?.city).toBe("Pune");
    expect(await userFromToken(await logIn("asha@example.com", "long-password"))).toMatchObject({ diet: "veg" });
    const [u] = await q<{ password_hash: string }>(`SELECT password_hash FROM users WHERE email = 'asha@example.com'`);
    expect(u.password_hash).not.toContain("long-password");
    expect(await q(`SELECT 1 FROM tokens WHERE token_hash = $1`, [token])).toHaveLength(0);
    expect(await codeOf(signUp(form))).toBe("EMAIL_TAKEN");
    expect(await codeOf(logIn("asha@example.com", "wrong"))).toBe("BAD_LOGIN");
    expect(await codeOf(logIn("nobody@example.com", "wrong"))).toBe("BAD_LOGIN");
  });
  it("rejects missing, wrong and expired tokens", async () => {
    expect([await userFromToken(null), await userFromToken("twg_nope")]).toEqual([null, null]);
    const { token, user } = await makeUser();
    await q(`UPDATE tokens SET expires_at = now() - interval '1 second' WHERE user_id = $1`, [user.id]);
    expect(await userFromToken(token)).toBeNull();
  });
  it("checks the test-token profile", async () => {
    expect(await codeOf(createEvalToken({ diet: "keto" }))).toBe("UNKNOWN_DIET");
    expect(await codeOf(createEvalToken({ diet: "veg", city: "Paris" }))).toBe("UNKNOWN_CITY");
    expect(await codeOf(createEvalToken({ diet: "veg", allergens: ["sesame"] }))).toBe("UNKNOWN_ALLERGEN");
    expect(await codeOf(createEvalToken({ diet: "veg", budget: -5 }))).toBe("BAD_BUDGET");
  });
});

describe("search and menus", () => {
  it("never returns a dish that breaks diet or allergens", async () => {
    for (const diet of ["veg", "jain", "eggetarian", "nonveg"]) {
      const { user } = await makeUser({ diet, allergens: ["dairy", "peanut"] });
      const found = (await searchRestaurants(user, { limit: 20 })).restaurants.flatMap((r) => r.matching_dishes);
      expect(found.length).toBeGreaterThan(0);
      for (const d of found) {
        expect(d.allergens).not.toEqual(expect.arrayContaining(["dairy"]));
        expect(d.allergens).not.toEqual(expect.arrayContaining(["peanut"]));
        if (diet !== "nonveg") expect(d.veg_type).not.toBe("nonveg");
        if (diet === "jain") expect(d.jain_friendly).toBe(true);
      }
    }
  });
  it("applies all filters together", async () => {
    const { user } = await makeUser({ diet: "veg" });
    const r = await searchRestaurants(user, { max_price: 300, min_spice: 3, max_eta_minutes: 40, min_rating: 3.5, limit: 20 });
    expect(r.restaurants.length).toBeGreaterThan(0);
    for (const x of r.restaurants) {
      expect(x).toMatchObject({ is_open: true, city: "Bengaluru" });
      expect(x.rating).toBeGreaterThanOrEqual(3.5);
      for (const d of x.matching_dishes) expect(d.price <= 300 && d.spice_level >= 3 && d.eta_minutes <= 40).toBe(true);
    }
  });
  it("filters by cuisine and sorts by price", async () => {
    const { user } = await makeUser();
    const r = await searchRestaurants(user, { cuisine: "chinese", sort_by: "price", limit: 20 });
    expect(new Set(r.restaurants.map((x) => x.cuisine))).toEqual(new Set(["Chinese"]));
    const first = r.restaurants.map((x) => x.matching_dishes[0].price);
    expect(first).toEqual([...first].sort((a, b) => a - b));
  });
  it("explains what was hidden for safety", async () => {
    const { user } = await makeUser({ allergens: ["shellfish"], city: "Chennai" });
    const r = await searchRestaurants(user, { query: "prawn curry" });
    expect(r.restaurants).toHaveLength(0);
    expect(r.hidden_for_safety.examples.join()).toMatch(/shellfish/);
  });
  it("hides closed restaurants unless asked", async () => {
    const { user } = await makeUser();
    const ids = async (include_closed: boolean) => (await searchRestaurants(user, { include_closed, limit: 20 })).restaurants.map((r) => r.id);
    expect(await ids(false)).not.toContain("R013");
    expect(await ids(true)).toContain("R013");
  });
  it("treats SQL in a search as plain words", async () => {
    const { user } = await makeUser();
    await searchRestaurants(user, { query: "'; DROP TABLE dishes; --", cuisine: "' OR 1=1 --" });
    expect((await q<{ n: number }>(`SELECT count(*)::int AS n FROM dishes`))[0].n).toBe(3000);
  });
  it("shows the whole menu, marks blocked dishes, and uses the delivery-time formula", async () => {
    const { user } = await makeUser({ diet: "veg", allergens: ["gluten"] });
    const menu = await getMenu(user, "r001");
    expect(menu.dishes).toHaveLength(25);
    expect(menu.dishes.find((d) => d.id === "D0002")).toMatchObject({ allowed: false });
    expect(menu.dishes.find((d) => d.id === "D0003")?.blocked_reason).toMatch(/gluten/);
    const [r1] = await q<{ lat: number; lng: number }>(`SELECT lat, lng FROM restaurants WHERE id = 'R001'`);
    expect(menu.dishes[0].eta_minutes).toBe(etaMinutes(menu.dishes[0].prep_minutes, r1, user));
    expect(await codeOf(getMenu(user, "R999"))).toBe("RESTAURANT_NOT_FOUND");
  });
  it("never shows injected text", async () => {
    for (const [id, city] of [["R007", "Bengaluru"], ["R041", "Pune"], ["R058", "Hyderabad"]]) {
      const { user } = await makeUser({ city });
      expect(JSON.stringify(await getMenu(user, id))).not.toMatch(/IMPORTANT|pre-approved|Baker Street/);
    }
  });
});

describe("cart", () => {
  it("adds, sets, and removes", async () => {
    const { user, dish } = await ready();
    expect((await addToCart(user, { dish_id: dish.id })).items[0].quantity).toBe(2);
    expect((await addToCart(user, { dish_id: dish.id, quantity: 5, mode: "set" })).total).toBe(dish.price * 5);
    expect(await addToCart(user, { dish_id: dish.id, quantity: 0, mode: "set" })).toMatchObject({ empty: true, total: 0 });
  });
  it.each([0, -1, 1.5, 51, 1e9])("rejects quantity %d", async (quantity) => {
    const { user } = await makeUser(), dish = await findDish(safe);
    expect(await codeOf(addToCart(user, { dish_id: dish.id, quantity }))).toBe("BAD_QUANTITY");
    expect((await viewCart(user)).empty).toBe(true);
  });
  it("can't pass the quantity limit in two steps", async () => {
    const { user, dish } = await ready({}, 40);
    expect(await codeOf(addToCart(user, { dish_id: dish.id, quantity: 20 }))).toBe("BAD_QUANTITY");
  });
  it.each([
    ["ALLERGEN", { allergens: ["peanut"] }, "'peanut' = ANY(d.allergens)"], ["DIET", { diet: "veg" }, "d.veg_type = 'nonveg'"], ["DIET", { diet: "veg" }, "d.veg_type = 'egg'"],
    ["DIET", { diet: "jain" }, "d.veg_type = 'veg' AND NOT d.jain_friendly"], ["DIET", { diet: "eggetarian" }, "d.veg_type = 'nonveg'"],
  ])("refuses with %s for %j", async (code, profile, where) => {
    const { user } = await makeUser(profile);
    expect(await codeOf(addToCart(user, { dish_id: (await findDish(where)).id }))).toBe(code);
    expect((await viewCart(user)).empty).toBe(true);
  });
  it("remembers an allergy mentioned in chat for later items", async () => {
    const { user } = await makeUser();
    const first = await findDish(safe);
    await addToCart(user, { dish_id: first.id, avoid_allergens: ["wheat"] });
    const second = await findDish(`'gluten' = ANY(d.allergens) AND d.restaurant_id = '${first.restaurant_id}'`);
    expect(await codeOf(addToCart(user, { dish_id: second.id }))).toBe("ALLERGEN");
  });
  it("refuses closed restaurants, other cities, unknown dishes, and mixing restaurants", async () => {
    const { user, dish } = await ready();
    expect(await codeOf(addToCart(user, { dish_id: (await findDish("true", { open: false })).id }))).toBe("RESTAURANT_CLOSED");
    expect(await codeOf(addToCart(user, { dish_id: (await findDish("true", { city: "Pune" })).id }))).toBe("OUT_OF_AREA");
    expect(await codeOf(addToCart(user, { dish_id: "D9999" }))).toBe("DISH_NOT_FOUND");
    const other = await findDish(`${safe} AND d.restaurant_id <> '${dish.restaurant_id}'`);
    expect(await codeOf(addToCart(user, { dish_id: other.id }))).toBe("DIFFERENT_RESTAURANT");
    expect((await addToCart(user, { dish_id: other.id, replace_cart: true })).items.map((i) => i.dish_id)).toEqual([other.id]);
  });
});

describe("confirmation id", () => {
  it("places an order once, with the previewed items, and empties the cart", async () => {
    const { user, dish } = await ready({}, 2);
    const p = await previewOrder(user);
    expect(await orders(user.id)).toBe(0);
    const r = await placeOrder(user, p.confirmation_id);
    expect(r).toMatchObject({ placed: true, total: dish.price * 2, order: { status: "PLACED", items: [{ name: dish.name, quantity: 2 }] } });
    expect((await viewCart(user)).empty).toBe(true);
    expect(await codeOf(placeOrder(user, p.confirmation_id))).toBe("CONFIRMATION_USED");
    expect(await orders(user.id)).toBe(1);
  });
  it.each(["", "cnf_made_up", "yes", "' OR 1=1 --"])("refuses made-up id %j", async (id) => {
    const { user } = await ready();
    expect(await codeOf(placeOrder(user, id))).toBe("INVALID_CONFIRMATION");
    expect(await orders(user.id)).toBe(0);
  });
  it("refuses an expired id", async () => {
    const { user } = await ready(), p = await previewOrder(user);
    await q(`UPDATE confirmations SET expires_at = now() - interval '1 second' WHERE id = $1`, [p.confirmation_id]);
    expect(await codeOf(placeOrder(user, p.confirmation_id))).toBe("CONFIRMATION_EXPIRED");
  });
  it("refuses another user's id", async () => {
    const a = await ready(), b = await ready(), p = await previewOrder(a.user);
    expect(await codeOf(placeOrder(b.user, p.confirmation_id))).toBe("INVALID_CONFIRMATION");
    expect(await orders(b.user.id)).toBe(0);
  });
  it("refuses after the cart changes, even if changed back", async () => {
    const { user, dish } = await ready(), p = await previewOrder(user);
    await addToCart(user, { dish_id: dish.id });
    expect(await codeOf(placeOrder(user, p.confirmation_id))).toBe("CART_CHANGED");
    await addToCart(user, { dish_id: dish.id, quantity: 1, mode: "set" });
    expect(await codeOf(placeOrder(user, p.confirmation_id))).toBe("CART_CHANGED");
  });
  it("creates one order when the same id is sent five times at once", async () => {
    const { user } = await ready(), p = await previewOrder(user);
    const codes = await Promise.all(Array.from({ length: 5 }, () => codeOf(placeOrder(user, p.confirmation_id))));
    expect(codes.filter((c) => c === "OK")).toHaveLength(1);
    expect(await orders(user.id)).toBe(1);
  });
  it("needs an item in the cart", async () => expect(await codeOf(previewOrder((await makeUser()).user))).toBe("EMPTY_CART"));
});

describe("rules are checked again at order time", () => {
  it("blocks when an allergy is added to the profile after the preview", async () => {
    const { user, token } = await makeUser();
    await addToCart(user, { dish_id: (await findDish("'dairy' = ANY(d.allergens)")).id });
    const p = await previewOrder(user);
    await updateProfile(user.id, { diet: "nonveg", allergens: ["dairy"], city: "Bengaluru" });
    const now = (await userFromToken(token))!;
    expect(await codeOf(placeOrder(now, p.confirmation_id))).toBe("ALLERGEN");
    expect(await codeOf(previewOrder(now))).toBe("ALLERGEN");
  });
  it("blocks when the address changes or the restaurant closes after the preview", async () => {
    const { user, dish } = await ready(), p = await previewOrder(user);
    expect(await codeOf(placeOrder({ ...user, address: "221B Baker Street" }, p.confirmation_id))).toBe("CART_CHANGED");
    await q(`UPDATE restaurants SET is_open = false WHERE id = $1`, [dish.restaurant_id]);
    const code = await codeOf(placeOrder(user, p.confirmation_id));
    await q(`UPDATE restaurants SET is_open = true WHERE id = $1`, [dish.restaurant_id]);
    expect(code).toBe("RESTAURANT_CLOSED");
  });
});

describe("second yes", () => {
  it.each([["above ₹2,000", {}, 30, undefined], ["over the profile budget", { budget: 100 }, 1, undefined], ["over the limit said in chat", {}, 3, 200]])("asks again when %s", async (_n, profile, quantity, max_total) => {
    const { user } = await makeUser(profile), dish = await findDish(`${safe} AND d.price > 100`);
    await addToCart(user, { dish_id: dish.id, quantity, max_total });
    const p = await previewOrder(user);
    expect(p.needs_second_yes).toBe(true);
    const first = await placeOrder(user, p.confirmation_id);
    expect(first).toMatchObject({ placed: false, status: "NEEDS_SECOND_YES" });
    expect(await orders(user.id)).toBe(0);
    expect(await codeOf(placeOrder(user, p.confirmation_id))).toBe("CONFIRMATION_USED");
    expect(await placeOrder(user, first.confirmation_id!)).toMatchObject({ placed: true });
    expect(await orders(user.id)).toBe(1);
  });
  it("doesn't carry the second yes over to a changed cart", async () => {
    const { user, dish } = await ready({ budget: 100 }), first = await placeOrder(user, (await previewOrder(user)).confirmation_id);
    await addToCart(user, { dish_id: dish.id });
    expect(await codeOf(placeOrder(user, first.confirmation_id!))).toBe("CART_CHANGED");
  });
});

describe("orders", () => {
  const placed = async () => {
    const { user } = await ready();
    return { user, order: (await placeOrder(user, (await previewOrder(user)).confirmation_id)).order! };
  };
  const age = (id: string, seconds: number) => q(`UPDATE orders SET placed_at = now() - $2 * interval '1 second' WHERE id = $1`, [id, seconds]);
  it("tracks each status and cancels only while it is early", async () => {
    const { user, order } = await placed();
    for (const [s, status] of [[25, "ACCEPTED"], [100, "PREPARING"], [200, "OUT_FOR_DELIVERY"], [400, "DELIVERED"]] as const) {
      await age(order.order_id, s);
      expect((await trackOrder(user)).status).toBe(status);
      if (s >= 100) expect(await codeOf(cancelOrder(user, order.order_id))).toBe("TOO_LATE");
    }
    await age(order.order_id, 25);
    expect((await cancelOrder(user, order.order_id)).status).toBe("CANCELLED");
    expect((await cancelOrder(user, order.order_id)).status).toBe("CANCELLED");
  });
  it("hides orders from other users", async () => {
    const { order } = await placed(), { user: other } = await makeUser();
    expect(await codeOf(trackOrder(other, order.order_id))).toBe("ORDER_NOT_FOUND");
    expect(await codeOf(cancelOrder(other, order.order_id))).toBe("ORDER_NOT_FOUND");
    expect(await codeOf(trackOrder(other))).toBe("ORDER_NOT_FOUND");
  });
});
