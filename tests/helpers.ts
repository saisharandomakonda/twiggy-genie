import { PGlite } from "@electric-sql/pglite";
import { createEvalToken, type ProfileInput, type User, userFromToken } from "@/lib/auth";
import { q, type Row, setDriver } from "@/lib/db";
import { RuleError } from "@/lib/rules";
import { setupDatabase } from "@/lib/seed";

/** A real Postgres, in memory, loaded with the full dataset. */
export async function startTestDatabase() {
  const pg = new PGlite();
  setDriver(async (text, params) => (await pg.query<Row>(text, params)).rows);
  return setupDatabase();
}

export async function makeUser(profile: Partial<ProfileInput> = {}) {
  const token = await createEvalToken({ diet: "nonveg", allergens: [], city: "Bengaluru", ...profile });
  return { token, user: (await userFromToken(token)) as User };
}

export async function codeOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
    return "OK";
  } catch (e) {
    if (e instanceof RuleError) return e.code;
    throw e;
  }
}

type DishRow = { id: string; restaurant_id: string; name: string; price: number; prep_minutes: number };
/** Finds a real dish by SQL condition, in an open Bengaluru restaurant unless told otherwise. */
export async function findDish(where: string, opts: { open?: boolean; city?: string } = {}) {
  const [d] = await q<DishRow>(
    `SELECT d.* FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.city = $1 AND r.is_open = $2 AND (${where}) ORDER BY d.id LIMIT 1`,
    [opts.city ?? "Bengaluru", opts.open ?? true],
  );
  if (!d) throw new Error(`No dish matches: ${where}`);
  return d;
}
