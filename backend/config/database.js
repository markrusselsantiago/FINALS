import "dotenv/config";
import pg from "pg";

const { Pool } = pg;

let pool;

function convertPlaceholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function wrapConnection(connection) {
  const wrapped = {
    query: async (sql, params) => {
      const converted = convertPlaceholders(sql);
      const result = await connection.query(converted, params);
      return [result.rows, result];
    },
    execute: async (sql, params) => {
      const converted = convertPlaceholders(sql);
      const result = await connection.query(converted, params);
      return [result.rows, result];
    },
    beginTransaction: async () => connection.query("BEGIN"),
    commit: async () => connection.query("COMMIT"),
    rollback: async () => connection.query("ROLLBACK"),
    release: () => connection.release(),
  };
  return wrapped;
}

export function getPool() {
  if (pool) return pool;

  const connectionString = process.env.SUPABASE_DB_URL?.trim() || process.env.DATABASE_URL?.trim();
  const sslMode = process.env.PGSSLMODE?.trim().toLowerCase();
  const ssl = connectionString || sslMode === "require"
    ? { rejectUnauthorized: false }
    : undefined;

  pool = new Pool(connectionString
    ? { connectionString, ssl, max: 10 }
    : {
        host: process.env.PGHOST || "localhost",
        port: Number(process.env.PGPORT || 5432),
        database: process.env.PGDATABASE || "postgres",
        user: process.env.PGUSER,
        password: process.env.PGPASSWORD,
        ssl,
        max: 10,
      });

  const nativeQuery = pool.query.bind(pool);
  pool.query = async (sql, params) => {
    const result = await nativeQuery(convertPlaceholders(sql), params);
    return [result.rows, result];
  };
  pool.execute = async (sql, params) => {
    const result = await nativeQuery(convertPlaceholders(sql), params);
    return [result.rows, result];
  };
  pool.getConnection = async () => {
    const client = await pool.connect();
    return wrapConnection(client);
  };

  return pool;
}

export async function closePool() {
  if (!pool) return;
  const currentPool = pool;
  pool = undefined;
  await currentPool.end();
}
