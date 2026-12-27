import { previewOrder } from "@/lib/commerce";
import { withUser } from "@/lib/http";

export const POST = (req: Request) => withUser(req, previewOrder);
