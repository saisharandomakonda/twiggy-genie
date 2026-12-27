import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { q } from "./db";
import { type Allergen, type Diet, normaliseAllergens, normaliseCity, normaliseDiet, RuleError } from "./rules";

export type User = {
  id: string; email: string | null; name: string; is_eval: boolean; diet: Diet; allergens: Allergen[];
  budget: number | null; address: string; city: string; lat: number; lng: number;
};
export const SESSION_COOKIE = "twiggy_session";
const USER_COLUMNS = "u.id, u.email, u.name, u.is_eval, u.diet, u.allergens, u.budget, u.address, u.city, u.lat, u.lng";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function issueToken(userId: string, kind: "session" | "mcp" | "eval") {
  const token = `twg_${randomBytes(32).toString("base64url")}`;
  await q(`INSERT INTO tokens (token_hash, user_id, kind, expires_at) VALUES ($1, $2, $3, now() + interval '60 days')`, [sha256(token), userId, kind]);
  return token;
}

export async function userFromToken(token: string | null | undefined): Promise<User | null> {
  if (!token) return null;
  const [user] = await q<User>(`SELECT ${USER_COLUMNS} FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = $1 AND t.expires_at > now()`, [sha256(token)]);
  return user ?? null;
}

export const revokeToken = (token: string) => q(`DELETE FROM tokens WHERE token_hash = $1`, [sha256(token)]);
export const bearer = (req: Request) => /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? null;

/** Accepts a bearer token (MCP, evals) or the web session cookie. */
export async function requireUser(req: Request): Promise<User> {
  const cookie = req.headers.get("cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];
  const user = await userFromToken(bearer(req) ?? cookie);
  if (!user) throw new RuleError("UNAUTHORIZED", "Log in or send a valid bearer token.", 401);
  return user;
}

export type ProfileInput = { diet: string; allergens?: string[] | null; city?: string | null; address?: string | null; budget?: number | null };

function cleanProfile(p: ProfileInput) {
  const place = normaliseCity(p.city || "Bengaluru");
  if (p.budget != null && (!Number.isInteger(p.budget) || p.budget < 1)) throw new RuleError("BAD_BUDGET", "Budget must be a whole number of rupees above 0.");
  return { ...place, diet: normaliseDiet(p.diet), allergens: normaliseAllergens(p.allergens), budget: p.budget ?? null, address: p.address?.trim().slice(0, 200) || `City centre, ${place.city}` };
}

async function insertUser(name: string, email: string | null, hash: string | null, isEval: boolean, input: ProfileInput) {
  const p = cleanProfile(input);
  const [row] = await q<{ id: string }>(
    `INSERT INTO users (name, email, password_hash, is_eval, diet, allergens, budget, address, city, lat, lng)
     VALUES ($1,$2,$3,$4,$5,$6::text[],$7,$8,$9,$10,$11) ON CONFLICT (email) DO NOTHING RETURNING id`,
    [name, email, hash, isEval, p.diet, p.allergens, p.budget, p.address, p.city, p.lat, p.lng],
  );
  if (!row) throw new RuleError("EMAIL_TAKEN", "An account with this email already exists.", 409);
  return row.id;
}

export async function signUp(input: ProfileInput & { name: string; email: string; password: string }) {
  const id = await insertUser(input.name, input.email.toLowerCase(), await bcrypt.hash(input.password, 10), false, input);
  return issueToken(id, "session");
}

const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);
export async function logIn(email: string, password: string) {
  const [row] = await q<{ id: string; password_hash: string }>(`SELECT id, password_hash FROM users WHERE email = $1`, [email.toLowerCase()]);
  // Compare against a dummy hash too, so response time does not reveal which emails exist.
  const ok = await bcrypt.compare(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) throw new RuleError("BAD_LOGIN", "Wrong email or password.", 401);
  return issueToken(row.id, "session");
}

export async function createEvalToken(input: ProfileInput) {
  return issueToken(await insertUser("Eval user", null, null, true, input), "eval");
}

export async function updateProfile(userId: string, input: ProfileInput) {
  const p = cleanProfile(input);
  await q(`UPDATE users SET diet=$2, allergens=$3::text[], budget=$4, address=$5, city=$6, lat=$7, lng=$8 WHERE id=$1`, [userId, p.diet, p.allergens, p.budget, p.address, p.city, p.lat, p.lng]);
}

/** Counts one use of `key`. Throws when the limit for the window is passed. */
export async function rateLimit(key: string, limit: number, window: "1 minute" | "1 day") {
  const [row] = await q<{ count: number }>(
    `INSERT INTO rate_limits (key, count, resets_at) VALUES ($1, 1, now() + $2::interval)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN rate_limits.resets_at < now() THEN 1 ELSE rate_limits.count + 1 END,
       resets_at = CASE WHEN rate_limits.resets_at < now() THEN now() + $2::interval ELSE rate_limits.resets_at END
     RETURNING count`,
    [key, window],
  );
  if (row.count > limit) throw new RuleError("RATE_LIMITED", "Too many requests. Please try again later.", 429);
}
