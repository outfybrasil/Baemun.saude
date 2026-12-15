import pg from 'pg';

const { Pool } = pg;

export const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ?? 'postgresql://baemun:baemun_dev@localhost:5432/baemun',
  max: 10,
  idleTimeoutMillis: 30_000,
});
