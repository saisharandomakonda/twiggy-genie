import { z } from "zod";
import { rateLimit } from "@/lib/auth";
import { q } from "@/lib/db";
import { runGenie } from "@/lib/genie";
import { body, withUser } from "@/lib/http";
import { sse } from "@/lib/sse";

export const maxDuration = 120;

export const POST = (req: Request) =>
  withUser(req, async (user) => {
    const { message } = await body(req, z.object({ message: z.string().trim().min(1).max(1000) }));
    // Protects the OpenAI budget: per person, and for everyone together.
    await rateLimit(`chat:${user.id}`, 80, "1 day");
    await rateLimit("chat:everyone", 2500, "1 day");
    return sse(runGenie(user, message));
  });

export const GET = (req: Request) =>
  withUser(req, (user) => q(`SELECT user_text, reply FROM (SELECT * FROM chat_turns WHERE user_id = $1 ORDER BY id DESC LIMIT 20) t ORDER BY id`, [user.id]));
export const DELETE = (req: Request) => withUser(req, async (user) => { await q(`DELETE FROM chat_turns WHERE user_id = $1`, [user.id]); return { ok: true }; });
