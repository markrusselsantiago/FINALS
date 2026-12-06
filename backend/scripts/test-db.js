import { closePool } from "../config/database.js";
import { inspectDatabaseConnection } from "../services/databaseService.js";

async function main() {
  try {
    const result = await inspectDatabaseConnection();
    console.log("MySQL connection successful.");
    console.log(`Server version: ${result.serverVersion}`);
    console.log(`Database: ${result.databaseName}`);
    console.log(`Port: ${result.port}`);
  } catch (error) {
    console.error(`MySQL connection test failed: ${error.message}`);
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
