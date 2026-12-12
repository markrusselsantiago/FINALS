import { getPool } from "../config/database.js";
import {
  createSessionToken,
  hashPassword,
  sessionLifetimeMs,
  spendPasswordCheckTime,
  verifyAndUpgradePassword,
} from "../services/authService.js";

function validEmail(value) {
  return typeof value === "string" && value.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

function cookieOptions() {
  const production = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: production,
    sameSite: production ? "none" : "lax",
    maxAge: sessionLifetimeMs,
    path: "/",
  };
}

export async function login(request, response, next) {
  try {
    const { email, password } = request.body || {};
    if (!validEmail(email) || typeof password !== "string" || password.length < 1 || password.length > 200) {
      return response.status(400).json({ error: "Enter a valid email and password." });
    }

    const [rows] = await getPool().execute(
      `SELECT u.id, u.employee_id, u.email, u.name, u.role, u.password_hash,
              u.is_active, e.status AS employee_status
       FROM app_users u
       LEFT JOIN employees e ON e.id = u.employee_id
       WHERE u.email = $1
       LIMIT 1`,
      [email.trim().toLowerCase()],
    );
    const account = rows[0];
    if (!account || !account.is_active || (account.role === "secretary" && account.employee_status === "Inactive")) {
      await spendPasswordCheckTime(password);
      return response.status(401).json({ error: "Incorrect email or password." });
    }

    const upgradedHash = await verifyAndUpgradePassword(password, account.password_hash);
    if (upgradedHash === null) return response.status(401).json({ error: "Incorrect email or password." });
    if (upgradedHash) {
      await getPool().execute(
        "UPDATE app_users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
        [upgradedHash, account.id],
      );
    }

    const token = createSessionToken(account);
    response.cookie("gai_session", token, cookieOptions());
    return response.status(200).json({
      user: {
        id: account.id,
        employee_id: account.employee_id,
        email: account.email,
        name: account.name,
        role: account.role,
        active: Number(account.is_active),
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function currentUser(request, response) {
  const permissions = request.user.role === "owner"
    ? []
    : request.user.perms;
  response.status(200).json({
    user: {
      id: request.user.id,
      employee_id: request.user.employee_id,
      email: request.user.email,
      name: request.user.name,
      role: request.user.role,
      active: request.user.active,
      perms: permissions,
    },
  });
}

export async function logout(request, response, next) {
  try {
    if (request.user && request.body?.recordActivity !== false) {
      await getPool().execute(
        `INSERT INTO activity_logs (created_by_user_id, user_name, action, detail)
         SELECT $1, $2, 'LOGOUT', ''
         WHERE EXISTS (
           SELECT 1 FROM app_settings
           WHERE setting_key = 'idb_migration_v1' AND setting_value = 'complete'
         )`,
        [request.user.id, request.user.name],
      );
    }
    response.clearCookie("gai_session", cookieOptions());
    response.status(204).end();
  } catch (error) {
    next(error);
  }
}

export async function createOwnerAccount(pool, { email, name, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  if (!validEmail(normalizedEmail)) throw new Error("Enter a valid owner email.");
  if (typeof name !== "string" || !name.trim() || name.trim().length > 100) {
    throw new Error("Owner name is required and must be 100 characters or fewer.");
  }
  if (typeof password !== "string" || password.length < 12 || password.length > 200) {
    throw new Error("Owner password must be between 12 and 200 characters.");
  }

  const [accounts] = await pool.query("SELECT COUNT(*) AS count FROM app_users");
  if (Number(accounts[0].count) > 0) throw new Error("An account already exists; owner setup is one-time only.");

  const passwordHash = await hashPassword(password);
  const [rows] = await pool.execute(
    "INSERT INTO app_users (email, name, role, password_hash, is_active) VALUES ($1, $2, 'owner', $3, TRUE) RETURNING id",
    [normalizedEmail, name.trim(), passwordHash],
  );
  return { id: rows[0].id, email: normalizedEmail, name: name.trim(), role: "owner" };
}
