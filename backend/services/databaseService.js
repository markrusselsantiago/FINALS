import { getPool } from "../config/database.js";

export async function inspectDatabaseConnection() {
  const [rows] = await getPool().query(
    "SELECT VERSION() AS serverVersion, DATABASE() AS databaseName, @@port AS port",
  );
  const result = rows[0];
  if (!result) throw new Error("MySQL did not return connection details.");
  return result;
}
