import "dotenv/config";
import mysql from "mysql2/promise";

let pool;

export function getPool() {
  if (pool) return pool;

  const user = process.env.MYSQL_USER?.trim();
  if (!user || user === "your_local_mysql_user") {
    throw new Error("Set MYSQL_USER in backend/.env before connecting to MySQL.");
  }
  if (process.env.MYSQL_PASSWORD === "replace_with_your_local_password") {
    throw new Error("Replace the MYSQL_PASSWORD placeholder in backend/.env before connecting to MySQL.");
  }

  const port = Number(process.env.MYSQL_PORT || 3306);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("MYSQL_PORT must be a valid TCP port.");
  }

  pool = mysql.createPool({
    host: process.env.MYSQL_HOST || "localhost",
    port,
    database: process.env.MYSQL_DATABASE || "gai_inventory",
    user,
    password: process.env.MYSQL_PASSWORD ?? "",
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: "utf8mb4",
    dateStrings: true,
  });

  return pool;
}

export async function closePool() {
  if (!pool) return;
  const currentPool = pool;
  pool = undefined;
  await currentPool.end();
}
