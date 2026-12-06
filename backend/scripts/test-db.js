import { closePool } from "../config/database.js";
import { inspectDatabaseConnection } from "../services/databaseService.js";

async function main() {
  try {
    const result = await inspectDatabaseConnection();
    console.log("PostgreSQL connection successful.");
    console.log(`Server version: ${result.serverVersion}`);
    console.log(`Database: ${result.databaseName}`);
    console.log(`Connected as: ${result.userName}`);
    console.log(`Port: ${result.port}`);
  } catch (error) {
    console.error(`PostgreSQL connection test failed: ${error.message}`);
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
