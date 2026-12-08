import "dotenv/config";
import { closePool, getPool } from "../config/database.js";

async function main() {
  try {
    const pool = getPool();
    const [tables] = await pool.query(
      `SELECT table_name AS "tableName"
       FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name`,
    );
    const [columns] = await pool.query(
      `SELECT table_name AS "tableName", column_name AS "columnName",
              data_type AS "columnType", is_nullable AS nullable,
              column_default AS "defaultValue"
       FROM information_schema.columns
       WHERE table_schema = 'public'
       ORDER BY table_name, ordinal_position`,
    );
    const [foreignKeys] = await pool.query(
      `SELECT tc.table_name AS "tableName", kcu.column_name AS "columnName",
              ccu.table_name AS "referencedTable",
              ccu.column_name AS "referencedColumn",
              tc.constraint_name AS "constraintName"
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name
       JOIN information_schema.constraint_column_usage ccu
         ON ccu.constraint_name = tc.constraint_name
       WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
       ORDER BY tc.table_name, tc.constraint_name`,
    );

    console.log(JSON.stringify({ tables, columns, foreignKeys }, null, 2));
  } catch (error) {
    console.error(`Schema inspection failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    try {
      await closePool();
    } catch (error) {
      console.error(`Could not close the PostgreSQL connection pool: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

await main();
