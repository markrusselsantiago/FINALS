import { getPool } from "../config/database.js";
import { verifySessionToken } from "../services/authService.js";

function sessionCookie(request) {
  const cookieHeader = request.headers.cookie || "";
  const cookie = cookieHeader
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith("gai_session="));
  return cookie ? decodeURIComponent(cookie.slice("gai_session=".length)) : "";
}

export async function requireAuthentication(request, response, next) {
  const token = sessionCookie(request);
  if (!token) return response.status(401).json({ error: "Authentication required." });

  try {
    const claims = verifySessionToken(token);
    const [rows] = await getPool().execute(
      `SELECT u.id, u.employee_id, u.email, u.name, u.role, u.is_active,
              e.status AS employee_status
       FROM app_users u
       LEFT JOIN employees e ON e.id = u.employee_id
       WHERE u.id = $1
       LIMIT 1`,
      [claims.sub],
    );
    const account = rows[0];
    if (!account || !account.is_active || (account.role === "secretary" && account.employee_status === "Inactive")) {
      return response.status(401).json({ error: "Your session is no longer active." });
    }

    const [permissionRows] = await getPool().execute(
      "SELECT permission_code FROM app_user_permissions WHERE user_id = $1 ORDER BY permission_code",
      [account.id],
    );
    request.user = {
      id: account.id,
      employee_id: account.employee_id,
      email: account.email,
      name: account.name,
      role: account.role,
      active: Number(account.is_active),
      perms: permissionRows.map((row) => row.permission_code),
      tokenExpiresAt: Number(claims.exp) * 1000,
    };
    return next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      return response.status(401).json({ error: "Your session is invalid or expired." });
    }
    return next(error);
  }
}

export async function optionalAuthentication(request, _response, next) {
  const token = sessionCookie(request);
  if (!token) return next();

  try {
    const claims = verifySessionToken(token);
    const [rows] = await getPool().execute(
      "SELECT id, name FROM app_users WHERE id = $1 LIMIT 1",
      [claims.sub],
    );
    if (rows[0]) request.user = { id: rows[0].id, name: rows[0].name };
    return next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") return next();
    return next(error);
  }
}

export function requireOwner(request, response, next) {
  if (request.user?.role !== "owner") {
    return response.status(403).json({ error: "Owner access is required." });
  }
  return next();
}

export function requirePermission(permission) {
  return (request, response, next) => {
    if (request.user?.role === "owner" || request.user?.perms.includes(permission)) return next();
    return response.status(403).json({ error: "You do not have permission to access this module." });
  };
}

export function requireSameSiteRequest(request, response, next) {
  if (request.get("X-Requested-With") !== "XMLHttpRequest") {
    return response.status(403).json({ error: "A same-site request header is required." });
  }
  return next();
}
