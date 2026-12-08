import "dotenv/config";
import { closePool, getPool } from "../config/database.js";
import { createOwnerAccount } from "../controllers/authController.js";
import { ask, askSecret } from "./prompts.js";

async function main() {
  try {
    const email = await ask("Owner email: ");
    const name = await ask("Owner name: ");
    const password = await askSecret("Owner password (minimum 12 characters): ");
    const account = await createOwnerAccount(getPool(), { email, name, password });
    console.log(`Created initial owner account ${account.email} (id ${account.id}).`);
  } catch (error) {
    console.error(`Owner setup failed: ${error.message}`);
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
