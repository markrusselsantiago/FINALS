import "dotenv/config";
import { closePool, getPool } from "../config/database.js";
import { hashPassword } from "../services/authService.js";
import { ask, askSecret } from "./prompts.js";

async function main() {
  try {
    const email = (await ask("Owner email: ")).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) {
      throw new Error("Enter a valid owner email.");
    }

    const password = await askSecret("New owner password (12-200 characters): ");
    const confirmation = await askSecret("Confirm new owner password: ");
    if (password.length < 12 || password.length > 200) {
      throw new Error("Owner password must be between 12 and 200 characters.");
    }
    if (password !== confirmation) throw new Error("The passwords do not match.");

    const pool = getPool();
    const [accounts] = await pool.query(
      "SELECT id FROM app_users WHERE email = $1 AND role = 'owner' AND is_active = TRUE LIMIT 1",
      [email],
    );
    if (!accounts[0]) throw new Error("No active owner account was found for that email.");

    const passwordHash = await hashPassword(password);
    const [updated] = await pool.execute(
      `UPDATE app_users
       SET password_hash = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND role = 'owner' AND is_active = TRUE
       RETURNING id`,
      [passwordHash, accounts[0].id],
    );
    if (updated.length !== 1) throw new Error("The owner account changed before the password could be reset.");

    console.log("Owner password updated. Sign in with the new password.");
  } catch (error) {
    console.error(`Owner password reset failed: ${error.message}`);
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
