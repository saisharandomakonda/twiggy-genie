import { z } from "zod";
import { placeOrder, trackOrder } from "@/lib/commerce";
import { body, withUser } from "@/lib/http";

export const GET = (req: Request) => withUser(req, (user) => trackOrder(user));
export const POST = (req: Request) => withUser(req, async (user) => placeOrder(user, (await body(req, z.object({ confirmation_id: z.string().max(80) }))).confirmation_id));
