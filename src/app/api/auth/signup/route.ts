import { cookies } from "next/headers";
import { z } from "zod";
import { rateLimit, SESSION_COOKIE, signUp } from "@/lib/auth";
import { body, handle, ipOf, profileSchema } from "@/lib/http";
import { cookieOptions } from "@/lib/cookie";

const schema = profileSchema.extend({ name: z.string().trim().min(1).max(60), email: z.email().max(200), password: z.string().min(8).max(72) });

export const POST = (req: Request) =>
  handle(async () => {
    await rateLimit(`signup:${ipOf(req)}`, 20, "1 minute");
    (await cookies()).set(SESSION_COOKIE, await signUp(await body(req, schema)), cookieOptions);
    return { ok: true };
  });
