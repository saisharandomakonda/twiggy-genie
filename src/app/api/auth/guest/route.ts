import { cookies } from "next/headers";
import { createEvalToken, rateLimit, SESSION_COOKIE } from "@/lib/auth";
import { cookieOptions } from "@/lib/cookie";
import { handle, ipOf } from "@/lib/http";

/** A private throwaway account, so visitors can try Genie without signing up and never share a cart. */
export const POST = (req: Request) =>
  handle(async () => {
    await rateLimit(`guest:${ipOf(req)}`, 20, "1 minute");
    const token = await createEvalToken({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
    (await cookies()).set(SESSION_COOKIE, token, cookieOptions);
    return { ok: true };
  });
