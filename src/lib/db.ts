import { Pool, type PoolConfig } from "pg";

// Reads DATABASE_URL, falling back to POSTGRES_URL (both are injected by Vercel's Neon
// integration). Pool is cached on globalThis so Next dev hot-reloads don't leak connections.

export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;
}

function poolConfig(url: string): PoolConfig {
  const isLocal = /@(localhost|127\.0\.0\.1|\[::1\])(:|\/)/.test(url);
  const hasSslParam = /[?&]sslmode=/.test(url);
  return {
    connectionString: url,
    max: 5,
    ssl: isLocal || hasSslParam ? undefined : { rejectUnauthorized: false },
  };
}

const g = globalThis as unknown as { __tlaPool?: Pool };

export function getPool(): Pool {
  const url = databaseUrl();
  if (!url) {
    throw new Error("No database configured: set DATABASE_URL or POSTGRES_URL.");
  }
  if (!g.__tlaPool) g.__tlaPool = new Pool(poolConfig(url));
  return g.__tlaPool;
}

export async function closePool(): Promise<void> {
  if (g.__tlaPool) {
    await g.__tlaPool.end();
    g.__tlaPool = undefined;
  }
}
