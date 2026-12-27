import { z } from "zod";
import { requireUser, type User } from "./auth";
import { RuleError } from "./rules";

export async function handle(work: () => Promise<unknown>) {
  try {
    const result = await work();
    return result instanceof Response ? result : Response.json(result);
  } catch (e) {
    if (e instanceof RuleError) return Response.json({ error: { code: e.code, message: e.message } }, { status: e.status });
    if (e instanceof z.ZodError) return Response.json({ error: { code: "BAD_INPUT", message: z.prettifyError(e) } }, { status: 400 });
    console.error(e);
    return Response.json({ error: { code: "INTERNAL", message: "Something went wrong." } }, { status: 500 });
  }
}
export const withUser = (req: Request, work: (user: User) => Promise<unknown>) => handle(async () => work(await requireUser(req)));

export async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const json = await req.json().catch(() => { throw new RuleError("BAD_JSON", "Send a JSON body."); });
  return schema.parse(json);
}

export const profileSchema = z.object({
  diet: z.string().max(20), allergens: z.array(z.string().max(40)).max(20).nullish(), city: z.string().max(40).nullish(),
  address: z.string().max(200).nullish(), budget: z.number().nullish(),
});
export const ipOf = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
