import { createEvalToken, rateLimit } from "@/lib/auth";
import { body, handle, ipOf, profileSchema } from "@/lib/http";

/** Required by the brief: a fresh user with this profile, and a token that works as the MCP bearer token. */
export const POST = (req: Request) =>
  handle(async () => {
    const profile = await body(req, profileSchema);
    await rateLimit(`eval:${ipOf(req)}`, 300, "1 minute");
    return { token: await createEvalToken(profile) };
  });
