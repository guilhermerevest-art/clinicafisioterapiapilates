import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "./schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = PgDatabase<any, typeof schema>;

// Pool não conecta ao criar; sem DATABASE_URL só falha na 1ª query.
export const db: Db = drizzle(
  new Pool({ connectionString: process.env.DATABASE_URL, max: 5 }),
  { schema },
);
