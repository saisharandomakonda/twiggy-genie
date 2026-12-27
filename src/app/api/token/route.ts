import { issueToken } from "@/lib/auth";
import { withUser } from "@/lib/http";

/** A personal MCP token for the logged-in user, shown once. */
export const POST = (req: Request) => withUser(req, async (user) => ({ token: await issueToken(user.id, "mcp") }));
