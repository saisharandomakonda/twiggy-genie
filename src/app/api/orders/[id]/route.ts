import { cancelOrder, trackOrder } from "@/lib/commerce";
import { withUser } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };
export const GET = (req: Request, { params }: Ctx) => withUser(req, async (user) => trackOrder(user, (await params).id));
export const DELETE = (req: Request, { params }: Ctx) => withUser(req, async (user) => cancelOrder(user, (await params).id));
