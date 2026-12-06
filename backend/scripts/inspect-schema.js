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
              column_default AS "defaultValue", is_identity AS "isIdentity"
       FROM information_schema.columns
       WHERE table_schema = 'public'
       ORDER BY table_name, ordinal_position`,
    );
    const [foreignKeys] = await pool.query(
      `SELECT tc.table_name AS "tableName", kcu.column_name AS "columnName",
              ccu.table_name AS "referencedTable", ccu.column_name AS "referencedColumn",
              tc.constraint_name AS "constraintName"
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
       JOIN information_schema.constraint_column_usage ccu
         ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
       WHERE tc.table_schema = 'public' AND tc.constraint_type = 'FOREIGN KEY'
       ORDER BY tc.table_name, tc.constraint_name, kcu.ordinal_position`,
    );
    const [security] = await pool.query(
      `SELECT c.relname AS "tableName", c.relrowsecurity AS "rowLevelSecurity"
       FROM pg_class c
       WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
       ORDER BY c.relname`,
    );

    console.log(JSON.stringify({ tables, columns, foreignKeys, security }, null, 2));
  } catch (error) {
    console.error(`Schema inspection failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    try {
      await closePool();
    } catch (error) {
      console.error(`Could not close the database connection pool: ${error.message}`);
      process.exitCode = 1;
    }
  }
}

await main();
