import { closePool, getPool } from "../config/database.js";

// Verifies that supabase/schema.sql has been applied. The schema file is idempotent and
// is the single source of truth, so this script only checks and seeds default settings.
const requiredTables = [
  "employees", "app_users", "app_user_permissions", "inventory_items", "stock_movements",
  "customer_inquiries", "attendance_records", "payroll_runs", "payroll_payments",
  "activity_logs", "app_settings",
];

const initialSettings = [
  ["theme", "light"],
  ["state_revision", "0"],
];

async function main() {
  try {
    const pool = getPool();
    const [tables] = await pool.query(
      `SELECT table_name AS "tableName" FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    const existing = new Set(tables.map((row) => row.tableName));
    const missing = requiredTables.filter((table) => !existing.has(table));
    if (missing.length) {
      throw new Error(`Missing tables: ${missing.join(", ")}. Run supabase/schema.sql in the Supabase SQL Editor first.`);
    }

    const [security] = await pool.query(
      `SELECT relname AS "tableName" FROM pg_class
       WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity`,
    );
    const unprotected = security.map((row) => row.tableName).filter((table) => requiredTables.includes(table));
    if (unprotected.length) {
      throw new Error(`Row Level Security is off for: ${unprotected.join(", ")}. Re-run supabase/schema.sql.`);
    }

    for (const [key, value] of initialSettings) {
      await pool.execute(
        "INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?) ON CONFLICT (setting_key) DO NOTHING",
        [key, value],
      );
    }
    console.log(`Schema verified: ${requiredTables.length} tables present, Row Level Security enabled, default settings seeded.`);
  } catch (error) {
    console.error(`Schema alignment failed: ${error.message}`);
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
