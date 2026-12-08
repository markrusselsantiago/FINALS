import { closePool, getPool } from "../config/database.js";

const additions = [
  ["employees", "address", "VARCHAR(240) NOT NULL DEFAULT ''"],
  ["attendance_records", "deduction", "NUMERIC(12, 2) NOT NULL DEFAULT 0"],
  ["payroll_runs", "attendance_deductions", "NUMERIC(12, 2) NOT NULL DEFAULT 0"],
];

const initialSettings = [
  ["theme", "light"],
  ["state_revision", "0"],
];

async function main() {
  try {
    const pool = getPool();
    for (const [key, value] of initialSettings) {
      await pool.execute(
        "INSERT INTO app_settings (setting_key, setting_value) VALUES ($1, $2) ON CONFLICT (setting_key) DO NOTHING",
        [key, value],
      );
    }

    for (const [table, column, definition] of additions) {
      const [columns] = await pool.execute(
        `SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
        [table, column],
      );
      if (!columns.length) {
        await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
        console.log(`Added ${table}.${column} (${definition}).`);
      } else {
        console.log(`${table}.${column} already exists; unchanged.`);
      }
    }

    await pool.query("ALTER TABLE inventory_items ALTER COLUMN description TYPE TEXT");
    console.log("Expanded inventory_items.description to TEXT.");
  } catch (error) {
    console.error(`Schema alignment failed: ${error.message}`);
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
