import { closePool, getPool } from "../config/database.js";

async function main() {
  try {
    const pool = getPool();
    const [tables] = await pool.query(
      `SELECT TABLE_NAME AS tableName
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
       ORDER BY TABLE_NAME`,
    );
    const [columns] = await pool.query(
      `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName,
              COLUMN_TYPE AS columnType, IS_NULLABLE AS nullable,
              COLUMN_DEFAULT AS defaultValue, EXTRA AS extra
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
       ORDER BY TABLE_NAME, ORDINAL_POSITION`,
    );
    const [foreignKeys] = await pool.query(
      `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName,
              REFERENCED_TABLE_NAME AS referencedTable,
              REFERENCED_COLUMN_NAME AS referencedColumn,
              CONSTRAINT_NAME AS constraintName
       FROM information_schema.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = DATABASE()
         AND REFERENCED_TABLE_NAME IS NOT NULL
       ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION`,
    );

    console.log(JSON.stringify({ tables, columns, foreignKeys }, null, 2));
  } catch (error) {
    console.error(`Schema inspection failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    try {
      await closePool();
    } catch (error) {
      console.error(`Could not close the MySQL connection pool: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

await main();
