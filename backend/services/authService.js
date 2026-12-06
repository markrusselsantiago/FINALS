import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const LEGACY_PREFIX = "legacy:";
const TOKEN_LIFETIME_SECONDS = 8 * 60 * 60;

function jwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.startsWith("replace_with_") || secret.length < 32) {
    throw new Error("Set a random JWT_SECRET of at least 32 characters in backend/.env.");
  }
  return secret;
}

export function legacyPasswordHash(value) {
  let hash = 5381;
  for (const character of value) hash = ((hash * 33) ^ character.charCodeAt(0)) >>> 0;
  return hash.toString(36);
}

export async function hashPassword(value) {
  return bcrypt.hash(value, 12);
}

// Pre-computed hash used to spend the same time on unknown accounts as on real ones.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

export async function spendPasswordCheckTime(value) {
  await bcrypt.compare(value, DUMMY_HASH);
}

export async function verifyAndUpgradePassword(value, storedHash) {
  if (storedHash.startsWith(LEGACY_PREFIX)) {
    if (legacyPasswordHash(value) !== storedHash.slice(LEGACY_PREFIX.length)) return null;
    return hashPassword(value);
  }
  if (!(await bcrypt.compare(value, storedHash))) return null;
  return undefined;
}

export function createSessionToken(user) {
  return jwt.sign({ sub: String(user.id) }, jwtSecret(), {
    expiresIn: TOKEN_LIFETIME_SECONDS,
    issuer: "glass-aluminum-api",
    audience: "glass-aluminum-web",
  });
}

export function verifySessionToken(token) {
  return jwt.verify(token, jwtSecret(), {
    issuer: "glass-aluminum-api",
    audience: "glass-aluminum-web",
  });
}

export const sessionLifetimeMs = TOKEN_LIFETIME_SECONDS * 1000;
