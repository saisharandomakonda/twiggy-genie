import { updateProfile } from "@/lib/auth";
import { body, profileSchema, withUser } from "@/lib/http";

export const GET = (req: Request) => withUser(req, async (user) => user);
export const PUT = (req: Request) =>
  withUser(req, async (user) => {
    await updateProfile(user.id, await body(req, profileSchema));
    return { ok: true };
  });
