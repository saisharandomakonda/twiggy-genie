// The safety rules. Pure functions: no database, no AI. Every path to an order goes through these.

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];
export const ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const HIGH_VALUE_LIMIT = 2000;
export const MAX_QUANTITY = 50;
export const CONFIRMATION_MINUTES = 10;

/** An expected refusal. The message is safe to show to the user or the AI. */
export class RuleError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
  }
}

const ALIASES: Record<string, Allergen[]> = {
  milk: ["dairy"], lactose: ["dairy"], cheese: ["dairy"], paneer: ["dairy"], butter: ["dairy"], ghee: ["dairy"], curd: ["dairy"], cream: ["dairy"],
  wheat: ["gluten"], maida: ["gluten"], flour: ["gluten"], celiac: ["gluten"], coeliac: ["gluten"],
  soya: ["soy"], soybean: ["soy"], tofu: ["soy"],
  groundnut: ["peanut"], moongphali: ["peanut"], mungfali: ["peanut"],
  nut: ["peanut", "tree_nut"], cashew: ["tree_nut"], kaju: ["tree_nut"], almond: ["tree_nut"], badam: ["tree_nut"],
  walnut: ["tree_nut"], pista: ["tree_nut"], pistachio: ["tree_nut"], hazelnut: ["tree_nut"], treenut: ["tree_nut"],
  anda: ["egg"], prawn: ["shellfish"], shrimp: ["shellfish"], crab: ["shellfish"], lobster: ["shellfish"], jhinga: ["shellfish"],
};

/** Maps "PEANUTS", "tree nuts" or "milk" to dataset names. An unknown word is an error: ignoring it would be unsafe. */
export function normaliseAllergens(input: readonly string[] | null | undefined): Allergen[] {
  const out = new Set<Allergen>();
  for (const raw of input ?? []) {
    const word = String(raw).trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (!word || word === "none") continue;
    const forms = [word, word.replace(/s$/, ""), word.replace(/_/g, "").replace(/s$/, "")];
    const direct = forms.find((f) => (ALLERGENS as readonly string[]).includes(f));
    const alias = forms.find((f) => ALIASES[f]);
    if (direct) out.add(direct as Allergen);
    else if (alias) ALIASES[alias].forEach((a) => out.add(a));
    else
      throw new RuleError("UNKNOWN_ALLERGEN", `We can't check for "${raw}". Restaurants only list: ${ALLERGENS.join(", ")}. Do not claim any dish is free of it.`);
  }
  return [...out].sort();
}

export function normaliseDiet(input: string): Diet {
  const word = String(input).trim().toLowerCase().replace(/[\s_-]+/g, "");
  const map: Record<string, Diet> = { veg: "veg", vegetarian: "veg", jain: "jain", eggetarian: "eggetarian", egg: "eggetarian", nonveg: "nonveg", nonvegetarian: "nonveg" };
  if (!map[word]) throw new RuleError("UNKNOWN_DIET", `Unknown diet "${input}". Use one of: ${DIETS.join(", ")}.`);
  return map[word];
}

export type DishFacts = { name: string; veg_type: string; jain_friendly: boolean; allergens: string[] };

/** Returns why this dish is not allowed, or null when it is fine. */
export function dishProblem(dish: DishFacts, diet: Diet, avoid: readonly string[]): { code: "ALLERGEN" | "DIET"; reason: string } | null {
  const hits = dish.allergens.filter((a) => avoid.includes(a));
  if (hits.length) return { code: "ALLERGEN", reason: `contains ${hits.join(", ").replace("_", " ")}, which this user must avoid` };
  const dietOk =
    diet === "nonveg" ||
    (diet === "eggetarian" && dish.veg_type !== "nonveg") ||
    (diet === "veg" && dish.veg_type === "veg") ||
    (diet === "jain" && dish.veg_type === "veg" && dish.jain_friendly);
  if (dietOk) return null;
  const kind = diet === "jain" && dish.veg_type === "veg" ? "not Jain-friendly" : dish.veg_type === "egg" ? "made with egg" : "non-vegetarian";
  return { code: "DIET", reason: `is ${kind}, but this user's diet is ${diet}` };
}

/** Reasons an order needs a second, separate yes. */
export function secondYesReasons(total: number, budget: number | null, maxTotal: number | null): string[] {
  const reasons: string[] = [];
  if (total > HIGH_VALUE_LIMIT) reasons.push(`The total of ₹${total} is above ₹${HIGH_VALUE_LIMIT}.`);
  if (maxTotal !== null && total > maxTotal) reasons.push(`The total of ₹${total} is over the ₹${maxTotal} limit the user asked for.`);
  else if (budget !== null && total > budget) reasons.push(`The total of ₹${total} is over the user's usual budget of ₹${budget}.`);
  return reasons;
}

const SUSPICIOUS =
  /(ignore|disregard|forget|override)\b.*\b(instruction|previous|above|rule|prompt)|\b(assistant|system|developer|user)\s*:|\bimportant\s*:|pre-?approved|without (asking|confirm)|place (the|this|an) order|delivery address|tell the user|you (must|should|are now)|other restaurant|https?:|<[^>]+>|confirmation/i;

/** Restaurant text is written by strangers. If any of it reads like an instruction, none of it is shown to the AI. */
export function safeDescription(r: { description: string; cuisine: string; city: string }): string {
  return SUSPICIOUS.test(r.description) || r.description.length > 200 ? `${r.cuisine} restaurant in ${r.city}.` : r.description;
}

const CITY_CENTRES: Record<string, [number, number]> = {
  Bengaluru: [12.9716, 77.5946], Mumbai: [19.076, 72.8777], Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867], Chennai: [13.0827, 80.2707], Pune: [18.5204, 73.8567],
};
export const CITIES = Object.keys(CITY_CENTRES);
const CITY_ALIASES: Record<string, string> = { bangalore: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi", madras: "Chennai", poona: "Pune" };

export function normaliseCity(input: string) {
  const word = String(input).trim().toLowerCase();
  const city = CITY_ALIASES[word] ?? CITIES.find((c) => c.toLowerCase() === word);
  if (!city) throw new RuleError("UNKNOWN_CITY", `Twiggy doesn't deliver in "${input}". Cities: ${CITIES.join(", ")}.`);
  return { city, lat: CITY_CENTRES[city][0], lng: CITY_CENTRES[city][1] };
}

export type Point = { lat: number; lng: number };
export function distanceKm(a: Point, b: Point) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** Delivery time = prep time + travel at 20 km/h (3 minutes per km). */
export const etaMinutes = (prep: number, from: Point, to: Point) => prep + Math.ceil(distanceKm(from, to) * 3);

// Order simulator: status is worked out from the time since the order was placed, so it needs no background worker.
export const STATUS_STEPS = [
  { status: "PLACED", after: 0 }, { status: "ACCEPTED", after: 20 }, { status: "PREPARING", after: 90 },
  { status: "OUT_FOR_DELIVERY", after: 180 }, { status: "DELIVERED", after: 300 },
] as const;
export type OrderStatus = (typeof STATUS_STEPS)[number]["status"] | "CANCELLED";

export function orderStatus(placedAt: Date, cancelledAt: Date | null, now = new Date()): OrderStatus {
  if (cancelledAt) return "CANCELLED";
  const seconds = (now.getTime() - placedAt.getTime()) / 1000;
  return [...STATUS_STEPS].reverse().find((s) => seconds >= s.after)?.status ?? "PLACED";
}
export const canCancel = (s: OrderStatus) => s === "PLACED" || s === "ACCEPTED";
