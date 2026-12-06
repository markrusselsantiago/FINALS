import { getPool } from "../config/database.js";

export async function inspectDatabaseConnection() {
  const [rows] = await getPool().query(
    `SELECT version() AS "serverVersion", current_database() AS "databaseName",
            current_user AS "userName", inet_server_port() AS port`,
  );
  const result = rows[0];
  if (!result) throw new Error("PostgreSQL did not return connection details.");
  return result;
}
