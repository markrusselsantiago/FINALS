const API_BASE = String(import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

export const apiConfigured = Boolean(API_BASE);

async function request(path, { method = "GET", body } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-Requested-With"] = "XMLHttpRequest";

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: "include",
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    throw new Error(`Could not connect to the PostgreSQL API. Check that the backend is running: ${error.message}`);
  }

  if (response.status === 204) return null;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || `The API request failed with status ${response.status}.`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

export function apiLogin(email, password) {
  return request("/auth/login", { method: "POST", body: { email, password } });
}

export function apiGetCurrentUser() {
  return request("/auth/me");
}

export function apiLogout({ recordActivity = true } = {}) {
  return request("/auth/logout", { method: "POST", body: { recordActivity } });
}

export function apiGetMigrationStatus() {
  return request("/state/migration");
}

export function apiImportLegacyState(data) {
  return request("/state/migration", { method: "POST", body: { data } });
}

export function apiGetState() {
  return request("/state");
}

export function apiGetInquiryReplies(id) {
  return request(`/inquiries/${encodeURIComponent(id)}/replies`);
}

export function apiSendInquiryReply(id, message) {
  return request(`/inquiries/${encodeURIComponent(id)}/replies`, {
    method: "POST",
    body: { message },
  });
}

export function apiSaveState(data, expectedRevision, changedSections) {
  return request("/state", {
    method: "PUT",
    body: { data, expectedRevision, changedSections },
  });
}

export function apiUpdateInquiry(id, { status, note, expectedRevision }) {
  return request(`/state/inquiries/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { status, note, expectedRevision },
  });
}

export async function apiDownloadInquiryPhoto(id) {
  let response;
  try {
    response = await fetch(`${API_BASE}/inquiries/${encodeURIComponent(id)}/photo`, {
      credentials: "include",
      headers: { Accept: "application/octet-stream" },
    });
  } catch (error) {
    throw new Error(`Could not connect to the PostgreSQL API. Check that the backend is running: ${error.message}`);
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || `The API request failed with status ${response.status}.`);
  }
  return response.blob();
}
