import { neon } from "@neondatabase/serverless";

export type Row = Record<string, unknown>;
type Driver = (text: string, params: unknown[]) => Promise<Row[]>;

let driver: Driver | null = null;

/** Tests swap in an in-memory Postgres (PGlite) here. */
export function setDriver(d: Driver) {
  driver = d;
}

export async function q<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  if (!driver) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    const sql = neon(url);
    driver = async (t, p) => (await sql.query(t, p)) as Row[];
  }
  return (await driver(text, params)) as T[];
}
