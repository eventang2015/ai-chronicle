import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { readFileSync } from "node:fs";
import { join } from "node:path";
export type Row = Record<string, unknown>;
export type Query = <T extends Row = Row>(
  sql: string,
  params?: unknown[],
) => Promise<T[]>;
export interface Database {
  transaction<T>(work: (q: Query) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
export const DB = Symbol("agent desk database");
export function migration() {
  return readFileSync(join(__dirname, "../schema.sql"), "utf8");
}
export async function embedded(): Promise<Database> {
  const db = new PGlite();
  await db.exec(migration());
  return {
    transaction: (work) =>
      db.transaction(async (tx) => {
        const q: Query = async <T extends Row>(
          sql: string,
          p: unknown[] = [],
        ) => (await tx.query<T>(sql, p)).rows;
        return work(q);
      }),
    close: () => db.close(),
  };
}
// Use a dedicated exercise database initialized with schema.sql.
export function postgres(host: string, password: string): Database {
  const pool = new Pool({
    host,
    password,
    user: "desk",
    database: "desk",
    max: 4,
    connectionTimeoutMillis: 5000,
  });
  return {
    async transaction(work) {
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query("BEGIN");
        const q: Query = async <T extends Row>(
          sql: string,
          p: unknown[] = [],
        ) => (await client.query<T>(sql, p)).rows;
        const result = await work(q);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch {
          broken = true;
        }
        throw error;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}
