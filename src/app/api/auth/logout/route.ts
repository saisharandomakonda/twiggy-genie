import { cookies } from "next/headers";
import { revokeToken, SESSION_COOKIE } from "@/lib/auth";
import { handle } from "@/lib/http";

export const POST = () =>
  handle(async () => {
    const jar = await cookies();
    const token = jar.get(SESSION_COOKIE)?.value;
    if (token) await revokeToken(token);
    jar.delete(SESSION_COOKIE);
    return { ok: true };
  });
