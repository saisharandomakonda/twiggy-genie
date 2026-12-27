import { z } from "zod";
import { addToCart, viewCart } from "@/lib/commerce";
import { body, withUser } from "@/lib/http";

const schema = z.object({
  dish_id: z.string().max(20), quantity: z.number().optional(), mode: z.enum(["add", "set"]).optional(),
  avoid_allergens: z.array(z.string().max(40)).max(20).optional(), max_total: z.number().int().positive().optional(), replace_cart: z.boolean().optional(),
});
export const GET = (req: Request) => withUser(req, viewCart);
export const POST = (req: Request) => withUser(req, async (user) => addToCart(user, await body(req, schema)));
