import { cookies } from "next/headers";
import { z } from "zod";
import { logIn, rateLimit, SESSION_COOKIE } from "@/lib/auth";
import { cookieOptions } from "@/lib/cookie";
import { body, handle, ipOf } from "@/lib/http";

export const POST = (req: Request) =>
  handle(async () => {
    await rateLimit(`login:${ipOf(req)}`, 20, "1 minute");
    const { email, password } = await body(req, z.object({ email: z.string().max(200), password: z.string().max(72) }));
    (await cookies()).set(SESSION_COOKIE, await logIn(email, password), cookieOptions);
    return { ok: true };
  });
