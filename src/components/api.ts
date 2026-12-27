export type Me = { name: string; email: string | null; diet: string; allergens: string[]; budget: number | null; address: string; city: string };
export type Cart = {
  empty: boolean; restaurant: { id: string; name: string; is_open: boolean } | null; total: number; max_total: number | null;
  items: { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }[]; eta_minutes: number | null; delivery_address: string;
};
export type Order = { order_id: string; status: string; restaurant: string; items: { name: string; quantity: number }[]; total: number; eta_minutes: number; can_cancel: boolean; timeline: { status: string }[] };

export const DIETS = [["veg", "Vegetarian"], ["jain", "Jain"], ["eggetarian", "Eggetarian"], ["nonveg", "Non-vegetarian"]] as const;
export const ALLERGENS = [["dairy", "Dairy"], ["gluten", "Gluten"], ["soy", "Soy"], ["peanut", "Peanut"], ["tree_nut", "Tree nuts"], ["egg", "Egg"], ["shellfish", "Shellfish"]] as const;
export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
export const STATUS_LABEL: Record<string, string> = {
  PLACED: "Order placed", ACCEPTED: "Accepted by the restaurant", PREPARING: "Being prepared", OUT_FOR_DELIVERY: "Out for delivery", DELIVERED: "Delivered", CANCELLED: "Cancelled",
};

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message ?? "Something went wrong. Please try again.");
  return json as T;
}
