import { getMenu } from "@/lib/commerce";
import { withUser } from "@/lib/http";

export const GET = (req: Request, { params }: { params: Promise<{ id: string }> }) => withUser(req, async (user) => getMenu(user, (await params).id));
