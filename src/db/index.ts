import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function getConnectionString(): string | undefined {
  // When the deployment is explicitly pinned to Supabase, never silently fall
  // back to a previously connected provider (for example a Neon DATABASE_URL).
  if (process.env.SUPABASE_PROJECT_REF) {
    return process.env.SUPABASE_DB_URL || undefined;
  }
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.POSTGRES_URL ||
    process.env.SUPABASE_DB_URL
  );
}

export function isDatabaseConfigured(): boolean {
  return Boolean(getConnectionString() || process.env.SQL_HOST);
}

export const createPool = () => {
  if (!global._postgresPool) {
    const connectionString = getConnectionString();
    const maxConnections = process.env.VERCEL ? 3 : 10;

    if (connectionString) {
      const isLocal =
        connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
      global._postgresPool = new Pool({
        connectionString,
        ssl: isLocal ? false : { rejectUnauthorized: false },
        max: maxConnections,
        connectionTimeoutMillis: 15000,
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env.SQL_HOST,
        port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        ssl: process.env.SQL_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
        max: maxConnections,
        connectionTimeoutMillis: 15000,
      });
    }

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
