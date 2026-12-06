import readline from "node:readline";
import { closePool, getPool } from "../config/database.js";
import { createOwnerAccount } from "../controllers/authController.js";

function ask(question) {
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => prompt.question(question, (answer) => {
    prompt.close();
    resolve(answer.trim());
  }));
}

function askSecret(question) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY || typeof input.setRawMode !== "function") {
      reject(new Error("Run this command in an interactive terminal so the password is not echoed."));
      return;
    }

    process.stdout.write(question);
    let value = "";
    const onData = (chunk) => {
      for (const character of chunk.toString()) {
        if (character === "\u0003") {
          input.setRawMode(false);
          input.pause();
          reject(new Error("Owner setup cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          input.setRawMode(false);
          input.pause();
          input.removeListener("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (character === "\u007f" || character === "\b") value = value.slice(0, -1);
        else value += character;
      }
    };

    input.setRawMode(true);
    input.resume();
    input.on("data", onData);
  });
}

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
