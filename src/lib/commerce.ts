import { createHash, randomBytes } from "node:crypto";
import type { User } from "./auth";
import { q } from "./db";
import {
  type Allergen, canCancel, CONFIRMATION_MINUTES, dishProblem, etaMinutes, MAX_QUANTITY, normaliseAllergens, normaliseCity,
  orderStatus, RuleError, safeDescription, secondYesReasons, STATUS_STEPS,
} from "./rules";

type Restaurant = {
  id: string; name: string; city: string; cuisine: string; description: string; lat: number; lng: number;
  rating: number; open_hours: string; is_open: boolean; price_band: number;
};
type Dish = {
  id: string; restaurant_id: string; name: string; veg_type: string; jain_friendly: boolean; spice_level: number;
  allergens: string[]; price: number; prep_minutes: number; rating: number;
};
const round1 = (n: number) => Math.round(Number(n) * 10) / 10;

const restaurantView = (r: Restaurant) => ({
  id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, description: safeDescription(r), rating: round1(r.rating),
  open_hours: r.open_hours, is_open: r.is_open, price_band: r.price_band,
});
const dishView = (d: Dish, r: Restaurant, user: User) => ({
  id: d.id, name: d.name, price: d.price, veg_type: d.veg_type, jain_friendly: d.jain_friendly, spice_level: d.spice_level,
  allergens: d.allergens, rating: round1(d.rating), prep_minutes: d.prep_minutes, eta_minutes: etaMinutes(d.prep_minutes, r, user),
});

export type SearchInput = {
  query?: string; cuisine?: string; city?: string; veg_only?: boolean; max_price?: number; min_rating?: number; max_eta_minutes?: number;
  min_spice?: number; max_spice?: number; avoid_allergens?: string[]; sort_by?: "rating" | "price" | "eta"; include_closed?: boolean; limit?: number;
};

export async function searchRestaurants(user: User, f: SearchInput) {
  const city = f.city ? normaliseCity(f.city).city : user.city;
  const avoid = [...new Set([...user.allergens, ...normaliseAllergens(f.avoid_allergens)])];
  const words = (f.query ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
  const rows = await q<{ r: Restaurant; d: Dish }>(
    `SELECT to_jsonb(r) AS r, to_jsonb(d) AS d FROM restaurants r JOIN dishes d ON d.restaurant_id = r.id
     WHERE r.city = $1 AND ($2::boolean OR r.is_open)
       AND ($3::text IS NULL OR r.cuisine ILIKE '%' || $3 || '%')
       AND (NOT $4::boolean OR d.veg_type = 'veg')
       AND ($5::int IS NULL OR d.price <= $5)
       AND ($6::real IS NULL OR r.rating >= $6)
       AND ($7::int IS NULL OR d.spice_level >= $7) AND ($8::int IS NULL OR d.spice_level <= $8)
       AND NOT EXISTS (SELECT 1 FROM unnest($9::text[]) w WHERE (d.name || ' ' || r.name || ' ' || r.cuisine) NOT ILIKE '%' || w || '%')`,
    [city, !!f.include_closed, f.cuisine ?? null, !!f.veg_only, f.max_price ?? null, f.min_rating ?? null, f.min_spice ?? null, f.max_spice ?? null, words],
  );

  const groups = new Map<string, { r: Restaurant; dishes: ReturnType<typeof dishView>[] }>();
  const hidden = new Map<string, string>();
  for (const { r, d } of rows) {
    const problem = dishProblem(d, user.diet, avoid);
    if (problem) {
      hidden.set(d.name, problem.reason);
      continue;
    }
    const view = dishView(d, r, user);
    if (f.max_eta_minutes != null && view.eta_minutes > f.max_eta_minutes) continue;
    if (!groups.has(r.id)) groups.set(r.id, { r, dishes: [] });
    groups.get(r.id)!.dishes.push(view);
  }
  const by = f.sort_by ?? "rating";
  const compare = (a: { rating: number; price: number; eta_minutes: number }, b: typeof a) =>
    by === "price" ? a.price - b.price : by === "eta" ? a.eta_minutes - b.eta_minutes : b.rating - a.rating;
  const restaurants = [...groups.values()].map(({ r, dishes }) => {
    const seen = new Set<string>();
    const best = dishes.sort(compare).filter((d) => !seen.has(d.name) && seen.add(d.name)).slice(0, 5);
    return { ...restaurantView(r), fastest_eta_minutes: Math.min(...dishes.map((d) => d.eta_minutes)), matching_dishes: best };
  });
  restaurants.sort((a, b) => (by === "rating" ? b.rating - a.rating : compare(a.matching_dishes[0], b.matching_dishes[0])));

  return {
    city, total_matches: restaurants.length, restaurants: restaurants.slice(0, f.limit ?? 6),
    hidden_for_safety: { count: hidden.size, examples: [...hidden].slice(0, 5).map(([name, reason]) => `${name} ${reason}`) },
    note: restaurants.length ? null : "No safe match. Say so honestly, then try a wider search (fewer words, another cuisine or price) and offer a real alternative.",
  };
}

async function findRestaurant(id: string) {
  const [r] = await q<Restaurant>(`SELECT * FROM restaurants WHERE id = $1`, [id.trim().toUpperCase()]);
  if (!r) throw new RuleError("RESTAURANT_NOT_FOUND", `There is no restaurant with id ${id}.`, 404);
  return r;
}

export async function getMenu(user: User, restaurantId: string) {
  const r = await findRestaurant(restaurantId);
  const { avoid } = await loadCart(user);
  const dishes = await q<Dish>(`SELECT * FROM dishes WHERE restaurant_id = $1 ORDER BY id`, [r.id]);
  return {
    restaurant: restaurantView(r),
    dishes: dishes.map((d) => {
      const problem = dishProblem(d, user.diet, avoid);
      return { ...dishView(d, r, user), allowed: !problem, blocked_reason: problem?.reason ?? null };
    }),
  };
}

type CartLine = { quantity: number } & Dish;

async function loadCart(user: User) {
  const [[cart], lines] = await Promise.all([
    q<{ restaurant_id: string | null; avoid_allergens: Allergen[]; max_total: number | null; version: number }>(`SELECT * FROM carts WHERE user_id = $1`, [user.id]),
    q<CartLine>(`SELECT ci.quantity, d.* FROM cart_items ci JOIN dishes d ON d.id = ci.dish_id WHERE ci.user_id = $1 ORDER BY d.id`, [user.id]),
  ]);
  const active = lines.length ? cart : undefined; // limits said in chat end with the cart they belong to
  return {
    lines, version: cart?.version ?? 0, restaurantId: active?.restaurant_id ?? null, maxTotal: active?.max_total ?? null,
    extraAvoid: active?.avoid_allergens ?? [], avoid: [...new Set([...user.allergens, ...(active?.avoid_allergens ?? [])])],
    total: lines.reduce((sum, l) => sum + l.price * l.quantity, 0),
  };
}
type Cart = Awaited<ReturnType<typeof loadCart>>;

async function cartView(user: User, cart: Cart) {
  const r = cart.restaurantId ? await findRestaurant(cart.restaurantId) : null;
  return {
    empty: cart.lines.length === 0,
    restaurant: r ? { id: r.id, name: r.name, is_open: r.is_open } : null,
    items: cart.lines.map((l) => ({ dish_id: l.id, name: l.name, quantity: l.quantity, unit_price: l.price, line_total: l.price * l.quantity, spice_level: l.spice_level, veg_type: l.veg_type })),
    total: cart.total, max_total: cart.maxTotal, avoiding_allergens: cart.avoid,
    eta_minutes: r ? Math.max(...cart.lines.map((l) => etaMinutes(l.prep_minutes, r, user))) : null,
    delivery_address: user.address,
  };
}
export const viewCart = async (user: User) => cartView(user, await loadCart(user));

export type AddInput = { dish_id: string; quantity?: number; mode?: "add" | "set"; avoid_allergens?: string[]; max_total?: number; replace_cart?: boolean };

export async function addToCart(user: User, input: AddInput) {
  const mode = input.mode ?? "add";
  const amount = input.quantity ?? 1;
  if (!Number.isInteger(amount) || amount < (mode === "set" ? 0 : 1)) throw new RuleError("BAD_QUANTITY", "Quantity must be a whole number of 1 or more. To remove a dish use mode 'set' with quantity 0.");

  const [dish] = await q<Dish>(`SELECT * FROM dishes WHERE id = $1`, [input.dish_id.trim().toUpperCase()]);
  if (!dish) throw new RuleError("DISH_NOT_FOUND", `There is no dish with id ${input.dish_id}.`, 404);
  const [restaurant, cart] = await Promise.all([findRestaurant(dish.restaurant_id), loadCart(user)]);
  const switching = cart.restaurantId !== null && cart.restaurantId !== restaurant.id;
  const inCart = cart.lines.find((l) => l.id === dish.id)?.quantity ?? 0;
  const quantity = mode === "set" ? amount : inCart + amount;

  const extraAvoid = [...new Set([...cart.extraAvoid, ...normaliseAllergens(input.avoid_allergens)])];
  if (quantity > 0) {
    const problem = dishProblem(dish, user.diet, [...user.allergens, ...extraAvoid]);
    if (problem) throw new RuleError(problem.code, `Not added: ${dish.name} ${problem.reason}. This can't be overridden here; offer a safe alternative.`, 422);
    if (!restaurant.is_open) throw new RuleError("RESTAURANT_CLOSED", `${restaurant.name} is closed and can't take orders.`, 422);
    if (restaurant.city !== user.city) throw new RuleError("OUT_OF_AREA", `${restaurant.name} is in ${restaurant.city}, but the user's address is in ${user.city}.`, 422);
    if (switching && !input.replace_cart) throw new RuleError("DIFFERENT_RESTAURANT", "The cart has food from another restaurant. Ask the user, then retry with replace_cart true to start a new cart.", 409);
    if (quantity > MAX_QUANTITY) throw new RuleError("BAD_QUANTITY", `At most ${MAX_QUANTITY} of one dish per order.`);
  }

  await q(
    `INSERT INTO carts (user_id, restaurant_id, avoid_allergens, max_total, version) VALUES ($1, $2, $3::text[], $4, 1)
     ON CONFLICT (user_id) DO UPDATE SET restaurant_id = $2, avoid_allergens = $3::text[], max_total = $4, version = carts.version + 1`,
    [user.id, quantity > 0 ? restaurant.id : cart.restaurantId, extraAvoid, input.max_total ?? cart.maxTotal],
  );
  if (switching && quantity > 0) await q(`DELETE FROM cart_items WHERE user_id = $1`, [user.id]);
  if (quantity === 0) await q(`DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2`, [user.id, dish.id]);
  else
    await q(`INSERT INTO cart_items (user_id, dish_id, quantity) VALUES ($1, $2, $3) ON CONFLICT (user_id, dish_id) DO UPDATE SET quantity = $3`, [user.id, dish.id, quantity]);
  return viewCart(user);
}

/** Re-checks every rule against the current profile, cart and restaurant. Used by both preview and place. */
async function checkedCart(user: User) {
  const cart = await loadCart(user);
  if (!cart.lines.length || !cart.restaurantId) throw new RuleError("EMPTY_CART", "The cart is empty. Add a dish first.", 422);
  for (const line of cart.lines) {
    const problem = dishProblem(line, user.diet, cart.avoid);
    if (problem) throw new RuleError(problem.code, `Can't order: ${line.name} ${problem.reason}. Remove it first.`, 422);
  }
  const restaurant = await findRestaurant(cart.restaurantId);
  if (!restaurant.is_open) throw new RuleError("RESTAURANT_CLOSED", `${restaurant.name} is closed and can't take orders.`, 422);
  if (restaurant.city !== user.city) throw new RuleError("OUT_OF_AREA", `${restaurant.name} doesn't deliver to ${user.city}.`, 422);
  const hash = createHash("sha256")
    .update(JSON.stringify([cart.version, cart.restaurantId, user.address, cart.maxTotal, cart.lines.map((l) => [l.id, l.quantity, l.price])]))
    .digest("hex");
  return { cart, hash, reasons: secondYesReasons(cart.total, user.budget, cart.maxTotal) };
}

async function newConfirmation(user: User, hash: string, total: number, stage: 1 | 2) {
  const id = `cnf_${randomBytes(18).toString("base64url")}`;
  const [row] = await q<{ expires_at: Date }>(
    `INSERT INTO confirmations (id, user_id, cart_hash, total, stage, expires_at) VALUES ($1,$2,$3,$4,$5, now() + $6 * interval '1 minute') RETURNING expires_at`,
    [id, user.id, hash, total, stage, CONFIRMATION_MINUTES],
  );
  return { confirmation_id: id, expires_at: new Date(row.expires_at).toISOString() };
}

export async function previewOrder(user: User) {
  const { cart, hash, reasons } = await checkedCart(user);
  return {
    cart: await cartView(user, cart), ...(await newConfirmation(user, hash, cart.total, 1)), needs_second_yes: reasons.length > 0, warnings: reasons,
    next_step: "Show the items, total, delivery time and address to the user. Call place_order only after the user replies yes to this preview.",
  };
}

export async function placeOrder(user: User, confirmationId: string) {
  const [c] = await q<{ cart_hash: string; stage: number; used_at: Date | null; expired: boolean }>(
    `SELECT cart_hash, stage, used_at, expires_at <= now() AS expired FROM confirmations WHERE id = $1 AND user_id = $2`, [confirmationId, user.id]);
  if (!c) throw new RuleError("INVALID_CONFIRMATION", "That confirmation id is not valid. Call preview_order first.", 422);
  if (c.used_at) throw new RuleError("CONFIRMATION_USED", "That confirmation id was already used. Call preview_order again for a new order.", 409);
  if (c.expired) throw new RuleError("CONFIRMATION_EXPIRED", "That preview has expired. Call preview_order again and ask the user again.", 422);

  const { cart, hash, reasons } = await checkedCart(user);
  if (c.cart_hash !== hash) throw new RuleError("CART_CHANGED", "The cart or address changed after the preview. Call preview_order again and ask the user again.", 409);

  if (reasons.length && c.stage < 2) {
    const [spent] = await q(`UPDATE confirmations SET used_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id`, [confirmationId]);
    if (!spent) throw new RuleError("CONFIRMATION_USED", "That confirmation id was already used.", 409);
    return {
      placed: false as const, status: "NEEDS_SECOND_YES", order: null, reasons, total: cart.total, ...(await newConfirmation(user, hash, cart.total, 2)),
      next_step: "NOT ordered yet. Tell the user these reasons, ask again, and call place_order with this new id only after a second yes.",
    };
  }

  // One statement: spend the id, create the order, copy the items, empty the cart. All of it happens or none of it does.
  const orderId = `ORD-${randomBytes(5).toString("hex").toUpperCase()}`;
  const view = await cartView(user, cart);
  const [done] = await q(
    `WITH spent AS (
       UPDATE confirmations SET used_at = now() WHERE id = $1 AND user_id = $2 AND used_at IS NULL AND expires_at > now()
         AND EXISTS (SELECT 1 FROM carts WHERE user_id = $2 AND version = $3) RETURNING id
     ), placed AS (
       INSERT INTO orders (id, user_id, restaurant_id, confirmation_id, total, address, eta_minutes)
       SELECT $4, $2, $5, spent.id, $6, $7, $8 FROM spent RETURNING id
     ), copied AS (
       INSERT INTO order_items (order_id, dish_id, name, price, quantity)
       SELECT placed.id, d.id, d.name, d.price, ci.quantity FROM placed, cart_items ci JOIN dishes d ON d.id = ci.dish_id WHERE ci.user_id = $2
     ), emptied AS (
       DELETE FROM cart_items WHERE user_id = $2 AND EXISTS (SELECT 1 FROM placed)
     ) SELECT id FROM placed`,
    [confirmationId, user.id, cart.version, orderId, cart.restaurantId, cart.total, user.address, view.eta_minutes],
  );
  if (!done) throw new RuleError("CONFIRMATION_USED", "That confirmation id was already used, or the cart just changed.", 409);
  return { placed: true as const, status: "PLACED", order: await trackOrder(user, orderId), reasons: [], total: cart.total, confirmation_id: null, expires_at: null, next_step: "Tell the user the order id and delivery time." };
}

type OrderRow = { id: string; restaurant: string; total: number; address: string; eta_minutes: number; placed_at: Date; cancelled_at: Date | null; items: { name: string; quantity: number; price: number }[] };

export async function trackOrder(user: User, orderId?: string) {
  const [o] = await q<OrderRow>(
    `SELECT o.*, r.name AS restaurant, (SELECT jsonb_agg(jsonb_build_object('name', i.name, 'quantity', i.quantity, 'price', i.price)) FROM order_items i WHERE i.order_id = o.id) AS items
     FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.user_id = $1 AND ($2::text IS NULL OR o.id = $2) ORDER BY o.placed_at DESC LIMIT 1`,
    [user.id, orderId?.trim().toUpperCase() || null],
  );
  if (!o) throw new RuleError("ORDER_NOT_FOUND", orderId ? `You have no order with id ${orderId}.` : "You have no orders yet.", 404);
  const placed = new Date(o.placed_at);
  const status = orderStatus(placed, o.cancelled_at ? new Date(o.cancelled_at) : null);
  return {
    order_id: o.id, status, restaurant: o.restaurant, items: o.items ?? [], total: o.total, delivery_address: o.address, eta_minutes: o.eta_minutes,
    placed_at: placed.toISOString(), can_cancel: canCancel(status),
    timeline: STATUS_STEPS.map((s) => ({ status: s.status, at: new Date(placed.getTime() + s.after * 1000).toISOString() })),
  };
}

export async function cancelOrder(user: User, orderId: string) {
  const order = await trackOrder(user, orderId);
  if (order.status === "CANCELLED") return order;
  if (!order.can_cancel) throw new RuleError("TOO_LATE", `Order ${order.order_id} is already ${order.status} and can't be cancelled.`, 409);
  await q(`UPDATE orders SET cancelled_at = now() WHERE id = $1 AND user_id = $2 AND cancelled_at IS NULL`, [order.order_id, user.id]);
  return trackOrder(user, order.order_id);
}
