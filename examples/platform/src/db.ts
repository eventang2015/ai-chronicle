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
export const DB = Symbol("platform db");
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
export function postgres(connectionString: string): Database {
  const pool = new Pool({
    connectionString,
    max: 4,
    connectionTimeoutMillis: 5000,
  });
  return {
    async transaction(work) {
      const client = await pool.connect();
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
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}
