import { readFileSync } from "node:fs";
import { join } from "node:path";
import { signUp } from "./auth";
import { q } from "./db";

export const DEMO_LOGIN = { email: "demo@twiggy.test", password: "twiggy-demo-2026" };

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");

export async function setupDatabase() {
  const schema = read("db/schema.sql").replace(/^\s*--.*$/gm, "");
  for (const statement of schema.split(";")) if (statement.trim()) await q(statement);

  await q(
    `INSERT INTO restaurants SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(id text, name text, city text, cuisine text,
       description text, lat double precision, lng double precision, rating real, open_hours text, is_open boolean, price_band int)
     ON CONFLICT (id) DO UPDATE SET is_open = EXCLUDED.is_open`,
    [read("data/restaurants.json")],
  );
  await q(
    `INSERT INTO dishes SELECT id, restaurant_id, name, veg_type, jain_friendly, spice_level,
       ARRAY(SELECT jsonb_array_elements_text(allergens)), price, prep_minutes, rating
     FROM jsonb_to_recordset($1::jsonb) AS x(id text, restaurant_id text, name text, veg_type text, jain_friendly boolean,
       spice_level int, allergens jsonb, price int, prep_minutes int, rating real)
     ON CONFLICT (id) DO NOTHING`,
    [read("data/dishes.json")],
  );
  // The test login listed in the README.
  if (!(await q(`SELECT 1 FROM users WHERE email = $1`, [DEMO_LOGIN.email])).length)
    await signUp({ ...DEMO_LOGIN, name: "Demo", diet: "veg", allergens: ["peanut"], city: "Bengaluru", address: "12 MG Road, Bengaluru", budget: 500 });
  return (await q(`SELECT (SELECT count(*)::int FROM restaurants) AS restaurants, (SELECT count(*)::int FROM dishes) AS dishes`))[0];
}
