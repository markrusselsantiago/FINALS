import { createClient } from "npm:@supabase/supabase-js@2.120.0";

// Lets the signed-in OWNER create, update and delete staff logins.
// This needs the service-role key, which only exists here on the server.
const allowedOrigins = (Deno.env.get("ALLOWED_ORIGINS") ||
  "https://markrusselsantiago.github.io,http://localhost:5173,http://127.0.0.1:5173")
  .split(",").map((o) => o.trim()).filter(Boolean);

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const PERMS = ["inventory", "transactions", "reports", "inquiries"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function corsHeaders(origin: string | null) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
  if (origin && allowedOrigins.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "authorization, apikey, content-type, x-client-info";
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Max-Age"] = "600";
  }
  return headers;
}

// deno-lint-ignore no-explicit-any
function fail(error: any) {
  if (error) throw new HttpError(400, error.message || "Database error.");
}

async function requireOwner(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Authentication required.");
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Your session is invalid or expired.");
  const { data: account } = await admin
    .from("app_users").select("id, role, is_active").eq("auth_user_id", data.user.id).maybeSingle();
  if (!account || !account.is_active || account.role !== "owner") {
    throw new HttpError(403, "Only the owner can manage accounts.");
  }
  return account as { id: number };
}

// deno-lint-ignore no-explicit-any
function readFields(body: any, { creating }: { creating: boolean }) {
  const name = String(body.name ?? "").trim();
  if (!name || name.length > 100) throw new HttpError(400, "Name is required (max 100 characters).");
  if (!["owner", "secretary"].includes(body.role)) throw new HttpError(400, "Role is invalid.");
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 200) throw new HttpError(400, "Enter a valid email address.");
  const perms: string[] = body.role === "secretary" ? (Array.isArray(body.perms) ? body.perms : []) : [];
  if (perms.some((p) => !PERMS.includes(p))) throw new HttpError(400, "A permission is invalid.");
  const password = body.password == null || body.password === "" ? null : String(body.password);
  if (password !== null && (password.length < 8 || password.length > 200)) {
    throw new HttpError(400, "Passwords must be between 8 and 200 characters.");
  }
  if (creating && password === null) throw new HttpError(400, "A password is required for new accounts.");
  const id = Number(body.id);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, "Account id is invalid.");
  const employeeId = body.employee_id == null ? null : Number(body.employee_id);
  return { id, name, role: body.role as string, email, perms, password, employeeId, active: Boolean(body.active) };
}

async function replacePermissions(userId: number, perms: string[]) {
  fail((await admin.from("app_user_permissions").delete().eq("user_id", userId)).error);
  if (perms.length) {
    fail((await admin.from("app_user_permissions").insert(perms.map((p) => ({ user_id: userId, permission_code: p })))).error);
  }
}

// deno-lint-ignore no-explicit-any
async function createAccount(body: any) {
  const f = readFields(body, { creating: true });
  const { data: existing } = await admin.from("app_users").select("id").eq("email", f.email).maybeSingle();
  if (existing) throw new HttpError(409, "That email is already registered.");

  const created = await admin.auth.admin.createUser({ email: f.email, password: f.password!, email_confirm: true });
  if (created.error || !created.data.user) throw new HttpError(400, created.error?.message || "Could not create the login.");
  const authId = created.data.user.id;

  const inserted = await admin.from("app_users").insert({
    id: f.id, employee_id: f.employeeId, email: f.email, name: f.name, role: f.role,
    is_active: f.active, auth_user_id: authId,
  });
  if (inserted.error) {
    await admin.auth.admin.deleteUser(authId); // don't leave an orphan login behind
    throw new HttpError(400, inserted.error.message);
  }
  await replacePermissions(f.id, f.perms);
  return { id: f.id };
}

// deno-lint-ignore no-explicit-any
async function updateAccount(body: any) {
  const f = readFields(body, { creating: false });
  const { data: row } = await admin.from("app_users").select("id, auth_user_id, email").eq("id", f.id).maybeSingle();
  if (!row) throw new HttpError(404, "Account not found.");

  const update = await admin.from("app_users").update({
    employee_id: f.employeeId, name: f.name, role: f.role, is_active: f.active,
  }).eq("id", f.id);
  fail(update.error);
  await replacePermissions(f.id, f.perms);

  const authChanges: { email?: string; password?: string } = {};
  if (f.email !== row.email) authChanges.email = f.email;
  if (f.password) authChanges.password = f.password;
  if (Object.keys(authChanges).length) {
    if (!row.auth_user_id) throw new HttpError(400, "This account has no login to update.");
    const result = await admin.auth.admin.updateUserById(row.auth_user_id, { ...authChanges, email_confirm: true });
    if (result.error) throw new HttpError(400, result.error.message);
    if (authChanges.email) fail((await admin.from("app_users").update({ email: f.email }).eq("id", f.id)).error);
  }
  return { id: f.id };
}

// deno-lint-ignore no-explicit-any
async function deleteAccount(body: any, caller: { id: number }) {
  const id = Number(body.id);
  if (!Number.isSafeInteger(id)) throw new HttpError(400, "Account id is invalid.");
  if (id === caller.id) throw new HttpError(400, "You cannot delete your own account.");
  const { data: row } = await admin.from("app_users").select("id, auth_user_id").eq("id", id).maybeSingle();
  if (!row) return { id };
  if (row.auth_user_id) {
    const result = await admin.auth.admin.deleteUser(row.auth_user_id); // cascades to app_users
    if (result.error) throw new HttpError(400, result.error.message);
  } else {
    fail((await admin.from("app_users").delete().eq("id", id)).error);
  }
  return { id };
}

Deno.serve(async (req) => {
  const headers = corsHeaders(req.headers.get("Origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  try {
    if (req.method !== "POST") throw new HttpError(405, "Use POST.");
    const origin = req.headers.get("Origin");
    if (origin && !allowedOrigins.includes(origin)) throw new HttpError(403, "Origin is not allowed.");
    const caller = await requireOwner(req);
    const body = await req.json().catch(() => ({}));
    let result;
    if (body.action === "create") result = await createAccount(body);
    else if (body.action === "update") result = await updateAccount(body);
    else if (body.action === "delete") result = await deleteAccount(body, caller);
    else throw new HttpError(400, "Unknown action.");
    return new Response(JSON.stringify(result), { status: 200, headers });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error(error);
    return new Response(
      JSON.stringify({ error: status === 500 ? "Internal server error." : (error as Error).message }),
      { status, headers },
    );
  }
});
