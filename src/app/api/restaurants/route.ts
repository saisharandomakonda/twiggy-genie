import { z } from "zod";
import { searchRestaurants } from "@/lib/commerce";
import { withUser } from "@/lib/http";

const num = z.coerce.number().optional(), flag = z.stringbool().optional();
const schema = z.object({
  query: z.string().max(80).optional(), cuisine: z.string().max(40).optional(), city: z.string().max(40).optional(), veg_only: flag, max_price: num, min_rating: num,
  max_eta_minutes: num, min_spice: num, max_spice: num, sort_by: z.enum(["rating", "price", "eta"]).optional(), include_closed: flag, limit: num,
});
export const GET = (req: Request) => withUser(req, (user) => searchRestaurants(user, schema.parse(Object.fromEntries(new URL(req.url).searchParams))));
