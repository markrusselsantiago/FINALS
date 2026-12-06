import "dotenv/config";
import pg from "pg";

const { Pool, types } = pg;

// Return dates as plain strings so the API payload keeps the shape the frontend expects:
//   date      -> "YYYY-MM-DD"
//   timestamp -> "YYYY-MM-DD HH:MM:SS" (naive local time, same as the old MySQL DATETIME strings)
types.setTypeParser(1082, (value) => value);
types.setTypeParser(1114, (value) => value);

let pool;

// Converts "?" placeholders to "$1, $2, ..." (skipping anything inside single quotes) so the
// SQL in the services stays close to what it was under mysql2.
function toPositional(sql) {
  let index = 0;
  let inString = false;
  let output = "";
  for (let position = 0; position < sql.length; position += 1) {
    const character = sql[position];
    if (character === "'") inString = !inString;
    output += !inString && character === "?" ? `$${++index}` : character;
  }
  return output;
}

// Every query resolves to [rows], mirroring the `const [rows] = await db.query(...)` shape.
function wrap(executor) {
  const run = async (sql, params = []) => {
    const result = await executor.query(toPositional(sql), params);
    return [result.rows];
  };
  return { query: run, execute: run };
}

function sslOption() {
  const mode = (process.env.DATABASE_SSL || "require").toLowerCase();
  if (mode === "disable") return false;
  // Supabase's pooler certificate chain is not in Node's default trust store. "require"
  // encrypts the connection; set DATABASE_SSL=verify and DATABASE_SSL_CA to also verify it.
  if (mode === "verify") return { rejectUnauthorized: true, ca: process.env.DATABASE_SSL_CA || undefined };
  return { rejectUnauthorized: false };
}

export function getPool() {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString || connectionString.includes("[YOUR-PASSWORD]") || connectionString.includes("replace_with_")) {
    throw new Error("Set DATABASE_URL in backend/.env to your Supabase Postgres connection string.");
  }

  const nativePool = new Pool({
    connectionString,
    ssl: sslOption(),
    max: Number(process.env.DATABASE_POOL_SIZE || 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  // An idle client dropped by the server must not crash the process.
  nativePool.on("error", (error) => console.error("Idle PostgreSQL client error:", error.message));

  pool = {
    ...wrap(nativePool),
    async getConnection() {
      const client = await nativePool.connect();
      return {
        ...wrap(client),
        beginTransaction: () => client.query("BEGIN"),
        commit: () => client.query("COMMIT"),
        rollback: () => client.query("ROLLBACK").catch(() => {}),
        release: () => client.release(),
      };
    },
    end: () => nativePool.end(),
  };
  return pool;
}

export async function closePool() {
  if (!pool) return;
  const currentPool = pool;
  pool = undefined;
  await currentPool.end();
}
