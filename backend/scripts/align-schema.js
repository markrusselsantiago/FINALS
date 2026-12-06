import { closePool, getPool } from "../config/database.js";

const additions = [
  {
    table: "employees",
    column: "address",
    definition: "VARCHAR(240) NOT NULL DEFAULT ''",
    statement: "ALTER TABLE employees ADD COLUMN address VARCHAR(240) NOT NULL DEFAULT ''",
  },
  {
    table: "attendance_records",
    column: "deduction",
    definition: "DECIMAL(12, 2) NOT NULL DEFAULT 0",
    statement: "ALTER TABLE attendance_records ADD COLUMN deduction DECIMAL(12, 2) NOT NULL DEFAULT 0",
  },
  {
    table: "payroll_runs",
    column: "attendance_deductions",
    definition: "DECIMAL(12, 2) NOT NULL DEFAULT 0",
    statement: "ALTER TABLE payroll_runs ADD COLUMN attendance_deductions DECIMAL(12, 2) NOT NULL DEFAULT 0",
  },
];

const initialSettings = [
  ["theme", "light"],
  ["state_revision", "0"],
];

async function main() {
  try {
    const pool = getPool();
    const [schemas] = await pool.query("SELECT DATABASE() AS databaseName");
    if (schemas[0]?.databaseName !== "gai_inventory") {
      throw new Error("Refusing schema alignment: MYSQL_DATABASE must be gai_inventory.");
    }

    for (const [key, value] of initialSettings) {
      await pool.execute(
        "INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES (?, ?)",
        [key, value],
      );
    }

    for (const addition of additions) {
      const [tables] = await pool.execute(
        `SELECT 1 FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND TABLE_TYPE = 'BASE TABLE'`,
        [addition.table],
      );
      if (!tables.length) throw new Error(`Required table ${addition.table} does not exist.`);

      const [columns] = await pool.execute(
        `SELECT 1 FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [addition.table, addition.column],
      );
      if (columns.length) {
        console.log(`${addition.table}.${addition.column} already exists; unchanged.`);
        continue;
      }

      await pool.query(addition.statement);
      console.log(`Added ${addition.table}.${addition.column} (${addition.definition}).`);
    }
  } catch (error) {
    console.error(`Schema alignment failed: ${error.message}`);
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
