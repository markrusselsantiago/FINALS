import {
  apiConfigured,
  apiGetState,
  apiSaveState,
  apiSendInquiryReply,
  apiUpdateInquiry,
} from "./api.js";

export const KEY = "gai-prototype-v1";
export const SESSION_MS = 288e5;

export const CATS = ["Aluminum", "Glass", "Accessories", "Others"];
export const LEGACY_CATEGORIES = { Hardware: "Accessories", Rubber: "Accessories", Other: "Others" };
export const categoryName = (category) =>
  Object.prototype.hasOwnProperty.call(LEGACY_CATEGORIES, category) ? LEGACY_CATEGORIES[category] : category;
export const ALUMINUM_TYPES = [
  "798 Series",
  "900 Series",
  "38 Series",
  "50 Series",
  "45 Profile",
  "75 Series",
  "Traditional Profiles",
  "Mullion Series",
  "Grill Designs",
  "Secondary Sections",
];
export const ACCESSORY_TYPES = [
  "Rollers",
  "Guides",
  "Brackets",
  "Locks",
  "Handles",
  "Gaskets",
  "Seals",
  "Hinges",
  "Patches",
  "Door Closers",
  "Screens",
  "Mesh",
  "Sealants",
  "Glazing",
  "Fasteners",
  "Tools",
];
export const ALUMINUM_COLORS = [
  "Wood 1",
  "Wood 2",
  "Wood 3",
  "Matte Gray",
  "Glossy Gray",
  "Brown",
  "Matte Black",
  "White",
];
export const GLASS_COLORS = ["Brown", "Smoke", "Reflective", "Clear"];
export const ACCESSORY_COLORS = ["White", "Black", "Silver", "Brown"];
export const UNITS = ["piece", "pair", "meter", "feet", "sheet", "box", "pack", "roll", "tube", "cartridge", "set", "liter", "kilogram", "other"];
export const DEFAULT_UNIT_BY_CATEGORY = {
  Glass: "piece",
  Aluminum: "piece",
  Accessories: "piece",
  Others: "piece",
};
export const PERMS = { inventory: "Inventory", transactions: "Stock in/out", reports: "Reports", inquiries: "Inquiries" };
export const SYSTEM_ROLES = ["owner", "secretary"];
export const CO = { name: "Nick's Glass & Aluminum" };
export const BK = { New: "i", Contacted: "w", Quoted: "w", Completed: "ok", Paid: "ok", Pending: "w", in: "ok", out: "w", Active: "ok" };
const ITEM_CODE_PREFIX = {
  Glass: "GLS",
  Aluminum: "ALU",
  Accessories: "ACC",
  Hardware: "HRD",
  Rubber: "RUB",
  Other: "OTH",
  Others: "OTH",
};

export const P = (n) => {
  const amount = Number(n || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return "₱" + amount.replace(/\.00$/, "");
};
export const PCompact = P;
export const PWhole = (n) => "₱" + Number(n || 0).toLocaleString("en-PH", { maximumFractionDigits: 0 });
export const Q = (n) => Number(n || 0).toLocaleString("en-PH", { maximumFractionDigits: 4 });
export const unitLabel = (unit) => {
  const value = String(unit ?? "");
  if (["piece", "pcs"].includes(value.toLowerCase())) return "pcs";
  return value ? value[0].toUpperCase() + value.slice(1) : "";
};
export const minStockLevel = (item) => Math.max(10, Number(item?.min_stock) || 0);
export const R = (n) => Math.round(n * 100) / 100;
export const R4 = (n) => Math.round(n * 1e4) / 1e4;
export const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
export const now = () => new Date().toLocaleString("sv-SE");
export const today = () => now().slice(0, 10);
export const bad = (message) => {
  throw new Error(message);
};
export const nid = (list) => list.reduce((m, x) => Math.max(m, x.id), 0) + 1;

export function nextItemCode(items, category) {
  const prefix = ITEM_CODE_PREFIX[category];
  if (!prefix) return bad("Select a valid item category.");
  const pattern = new RegExp(`^${prefix}-(\\d+)$`, "i");
  const highest = items.reduce((max, item) => {
    const match = pattern.exec(String(item.code ?? ""));
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `${prefix}-${String(highest + 1).padStart(3, "0")}`;
}

// prototype-only hash (the real system uses scrypt on the server)
export const hash = (s) => {
  let a = 5381;
  for (const c of s) a = ((a * 33) ^ c.charCodeAt(0)) >>> 0;
  return a.toString(36);
};

export function str(value, label, max = 200, required = 1) {
  const v = String(value ?? "").trim();
  if (required && !v) bad(label + " is required.");
  if (v.length > max) bad(label + " is too long (max " + max + ").");
  return v;
}

export function num(value, label, min = 0, required = 1) {
  if (value === "" || value == null) {
    if (!required) return 0;
    bad(label + " is required.");
  }
  const n = Number(value);
  if (!Number.isFinite(n)) bad(label + " must be a number.");
  if (n < min) bad(label + " cannot be less than " + min + ".");
  return n;
}

function createEmptyDatabase() {
  return {
    items: [],
    tx: [],
    session: null,
    glassThicknessUnitVersion: 1,
    secretaryAccessVersion: 1,
    runs: [],
    pays: [],
    attendance: [],
    act: [],
    users: [
      { id: 1, email: "owner@demo.com", name: "Owner", role: "owner", perms: [], pw: hash("owner123"), active: 1 },
    ],
    inq: [],
    emps: [],
  };
}

const IDB_NAME = "nicks-glass-aluminum-local";
const IDB_STORE = "app-state";
const IDB_RECORD_KEY = "current";
const TAB_SESSION_KEY = "gai-tab-session-v1";
const GLASS_THICKNESS_UNIT_VERSION = 1;
let databasePromise = null;
let apiRevision = null;
let cachedDatabase = null;
let loginDatabaseHandoff = false;
let databaseSaveQueue = Promise.resolve();

export function getCachedDB() {
  return cachedDatabase;
}

export function consumeLoginDatabaseHandoff() {
  if (!loginDatabaseHandoff) return null;
  loginDatabaseHandoff = false;
  return cachedDatabase;
}

function openLocalDatabase() {
  if (!globalThis.indexedDB) throw new Error("This browser does not support local database storage.");
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(IDB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(IDB_STORE))
          request.result.createObjectStore(IDB_STORE);
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => {
        databasePromise = null;
        reject(request.error || new Error("Could not open the local database."));
      };
      request.onblocked = () => {
        databasePromise = null;
        reject(new Error("The local database is blocked by another open tab. Close other app tabs and try again."));
      };
    });
  }
  return databasePromise;
}

function transactionCompletion(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () =>
      reject(transaction.error || new Error("The local database transaction failed."));
    transaction.onabort = () =>
      reject(transaction.error || new Error("The local database transaction was aborted."));
  });
}

function migrateGlassThicknessToInches(db) {
  const items = (db.items || []).map((item) => {
    if (categoryName(item.category) !== "Glass") return item;
    const nameMatch = /\b(\d+(?:\.\d+)?)\s*mm\b/i.exec(item.name || "");
    const storedThickness = item.thickness === "" || item.thickness == null ? NaN : Number(item.thickness);
    const millimeters = Number.isFinite(storedThickness)
      ? storedThickness
      : nameMatch
        ? Number(nameMatch[1])
        : NaN;
    if (!Number.isFinite(millimeters)) return item;

    const inches = Math.round((millimeters / 25.4) * 10000) / 10000;
    const name = nameMatch ? item.name.replace(nameMatch[0], `${inches} in`) : item.name;
    return { ...item, thickness: inches, ...(name !== item.name ? { name } : {}) };
  });
  return { ...db, items, glassThicknessUnitVersion: GLASS_THICKNESS_UNIT_VERSION };
}

export async function loadLocalDB() {
  const localDatabase = await openLocalDatabase();
  const transaction = localDatabase.transaction(IDB_STORE, "readonly");
  const completed = transactionCompletion(transaction);
  const request = transaction.objectStore(IDB_STORE).get(IDB_RECORD_KEY);
  const read = new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () =>
      reject(request.error || new Error("Could not read the local database."));
  });
  const [stored] = await Promise.all([read, completed]);

  let db = stored;
  let changed = false;
  if (!db) {
    db = createEmptyDatabase();
    changed = true;
  }
  if (Object.prototype.hasOwnProperty.call(db, "theme")) {
    db = { ...db };
    delete db.theme;
    changed = true;
  }
  if (db.glassThicknessUnitVersion !== GLASS_THICKNESS_UNIT_VERSION) {
    db = migrateGlassThicknessToInches(db);
    changed = true;
  }
  if (Array.isArray(db.emps)) {
    const emps = db.emps.map((employee) =>
      employee.pay_type === "daily" ? employee : { ...employee, pay_type: "daily" },
    );
    if (emps.some((employee, index) => employee !== db.emps[index])) {
      db = { ...db, emps };
      changed = true;
    }
  }
  if (db.secretaryAccessVersion !== 1) {
    db = {
      ...db,
      users: (db.users || []).map((user) =>
        user.role === "secretary" ? { ...user, perms: [] } : user,
      ),
      secretaryAccessVersion: 1,
    };
    changed = true;
  }
  const synchronized = synchronizeSecretaryEmployees(db);
  if (synchronized !== db) {
    db = synchronized;
    changed = true;
  }
  if (changed) await saveLocalDB(db);
  try {
    localStorage.removeItem(KEY);
  } catch (error) {
    throw new Error(`Could not clear the previous app data: ${error.message}`);
  }
  return db;
}

export async function loadDB({ user: initialUser, migration: initialMigration, state: initialState } = {}) {
  if (!apiConfigured) {
    cachedDatabase = await loadLocalDB();
    return cachedDatabase;
  }
  try {
    if (initialMigration && !initialMigration.complete) {
      apiRevision = null;
      cachedDatabase = { ...(await loadLocalDB()), session: null };
      return cachedDatabase;
    }

    const remote = initialState || (await apiGetState());
    if (typeof remote.migrationComplete !== "boolean") {
      throw new Error("The API state response is missing migration status. Restart the updated backend and try again.");
    }
    if (!remote.migrationComplete) {
      apiRevision = null;
      cachedDatabase = { ...(await loadLocalDB()), session: null };
      return cachedDatabase;
    }

    apiRevision = Number(remote.revision);
    const session = remote.data.session || (initialUser && {
      uid: initialUser.id,
      exp: Date.now() + SESSION_MS,
    });
    if (!session) throw new Error("The API state response did not include the current session.");
    const remoteData = { ...remote.data };
    delete remoteData.theme;
    cachedDatabase = {
      ...remoteData,
      revision: apiRevision,
      session,
    };
    if (initialUser && initialMigration?.complete) loginDatabaseHandoff = true;
    return cachedDatabase;
  } catch (error) {
    if (error.status !== 401) throw error;
    apiRevision = null;
    cachedDatabase = { ...(await loadLocalDB()), session: null };
    return cachedDatabase;
  }
}

export function synchronizeSecretaryEmployees(db) {
  const employees = Array.isArray(db.emps) ? db.emps : [];
  const accounts = Array.isArray(db.users) ? db.users : [];
  const linkedEmployeeIds = new Set(
    accounts
      .filter(
        (account) =>
          account.role === "secretary" &&
          employees.some((employee) => employee.id === account.employee_id),
      )
      .map((account) => account.employee_id),
  );
  const nameKey = (name) => String(name ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  let nextAccounts = accounts.map((account) => {
    if (account.role === "owner" && !account.active) return { ...account, active: 1 };
    if (account.role !== "secretary" || account.employee_id != null) return account;
    const key = nameKey(account.name);
    if (!key) return account;
    const matches = employees.filter(
      (employee) =>
        employee.position === "Secretary" &&
        !linkedEmployeeIds.has(employee.id) &&
        nameKey(employee.name) === key,
    );
    if (matches.length !== 1) return account;
    linkedEmployeeIds.add(matches[0].id);
    return { ...account, employee_id: matches[0].id };
  });
  nextAccounts = nextAccounts.map((account) => {
    if (account.role !== "secretary" || account.employee_id == null) return account;
    const employee = employees.find((candidate) => candidate.id === account.employee_id);
    if (!employee) return account;
    const active = Boolean(account.active) && employee.status === "Active";
    const activeValue = active ? 1 : 0;
    return Number(account.active) === activeValue ? account : { ...account, active: activeValue };
  });
  const nextEmployees = employees.map((employee) => {
    const account = nextAccounts.find(
      (candidate) =>
        candidate.role === "secretary" && candidate.employee_id === employee.id,
    );
    if (!account) return employee;
    const status = account.active ? "Active" : "Inactive";
    return employee.status === status ? employee : { ...employee, status };
  });
  if (
    nextAccounts.every((account, index) => account === accounts[index]) &&
    nextEmployees.every((employee, index) => employee === employees[index])
  )
    return db;
  return { ...db, users: nextAccounts, emps: nextEmployees };
}

async function saveLocalDB(db) {
  const localDatabase = await openLocalDatabase();
  const transaction = localDatabase.transaction(IDB_STORE, "readwrite");
  const completed = transactionCompletion(transaction);
  transaction.objectStore(IDB_STORE).put(db, IDB_RECORD_KEY);
  await completed;
}

export async function clearPersistedSession() {
  apiRevision = null;
  loginDatabaseHandoff = false;
  const db = await loadLocalDB();
  const cleared = { ...db, session: null };
  if (db.session != null) await saveLocalDB(cleared);
  cachedDatabase = cleared;
  return cleared;
}

export function hasTabSession() {
  try {
    const expiresAt = Number(sessionStorage.getItem(TAB_SESSION_KEY));
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) {
      sessionStorage.removeItem(TAB_SESSION_KEY);
      return false;
    }
    return true;
  } catch (error) {
    throw new Error(`Could not read the tab session: ${error.message}`);
  }
}

export function markTabSession(db) {
  const expiresAt = Number(db?.session?.exp);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) {
    throw new Error("Could not establish a tab session because the login session is invalid.");
  }
  try {
    sessionStorage.setItem(TAB_SESSION_KEY, String(expiresAt));
  } catch (error) {
    throw new Error(`Could not save the tab session: ${error.message}`);
  }
}

export function clearTabSession() {
  try {
    sessionStorage.removeItem(TAB_SESSION_KEY);
  } catch (error) {
    throw new Error(`Could not clear the tab session: ${error.message}`);
  }
}

async function persistDB(db) {
  let stateToCache = db;
  if (apiConfigured && db.session?.uid) {
    if (!Number.isSafeInteger(apiRevision)) {
      throw new Error("The current database revision is unavailable. Reload the page before saving.");
    }
    const previousMovements = new Map(
      (cachedDatabase?.tx || []).map((movement) => [Number(movement.id), movement]),
    );
    const movements = [];
    const movementSnapshots = [];
    for (const movement of db.tx || []) {
      const previous = previousMovements.get(Number(movement.id));
      if (!previous) {
        movements.push(movement);
      } else if (!previous.item_snapshot && movement.item_snapshot) {
        movementSnapshots.push({ id: movement.id, item_snapshot: movement.item_snapshot });
      }
    }
    const changedSections = [
      "items", "tx", "emps", "users", "inq", "attendance", "runs", "pays", "act",
    ].filter((section) => db[section] !== cachedDatabase?.[section]);
    if (movementSnapshots.length && !changedSections.includes("tx")) changedSections.push("tx");
    const result = await apiSaveState(
      { ...db, tx: movements, txSnapshots: movementSnapshots },
      apiRevision,
      changedSections,
    );
    apiRevision = result.revision;
    stateToCache = { ...db, revision: apiRevision };
  }
  await saveLocalDB(stateToCache);
  cachedDatabase = stateToCache;
}

export function saveDB(db) {
  const pendingSave = databaseSaveQueue.catch(() => {}).then(() => persistDB(db));
  databaseSaveQueue = pendingSave.catch(() => {});
  return pendingSave;
}

export async function saveInquiryUpdate(db, inquiryId, { status, note }) {
  if (!apiConfigured || !db.session?.uid) {
    await saveDB(db);
    return db;
  }
  if (!Number.isSafeInteger(apiRevision)) {
    throw new Error("The current database revision is unavailable. Reload the page before saving.");
  }

  const result = await apiUpdateInquiry(inquiryId, {
    status,
    note,
    expectedRevision: apiRevision,
  });
  const revision = Number(result.revision);
  if (!Number.isSafeInteger(revision) || revision < 0 || !result.inquiry) {
    throw new Error("The API returned an invalid inquiry update. Reload the page before saving again.");
  }
  apiRevision = revision;

  const stateToCache = {
    ...db,
    revision,
    inq: (db.inq || []).map((inquiry) =>
      Number(inquiry.id) === Number(inquiryId)
        ? {
            ...inquiry,
            status: result.inquiry.status,
            notes: result.inquiry.notes,
            updated_at: result.inquiry.updatedAt,
          }
        : inquiry,
    ),
  };
  await saveLocalDB(stateToCache);
  cachedDatabase = stateToCache;
  return stateToCache;
}

export async function sendInquiryReply(db, inquiryId, message, user) {
  const result = await apiSendInquiryReply(inquiryId, message);
  const revision = Number(result.revision);
  if (
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !result.reply ||
    !result.inquiry ||
    !["Contacted", "Quoted"].includes(result.inquiry.status)
  ) {
    throw new Error("The API returned an invalid email reply update. Reload the page before continuing.");
  }
  apiRevision = revision;

  const activity = {
    at: result.inquiry.updatedAt,
    user: user.name,
    action: "INQUIRY_UPDATE",
    detail: `#${inquiryId} -> ${result.inquiry.status} (email sent)`,
  };
  const stateToCache = {
    ...db,
    revision,
    inq: (db.inq || []).map((inquiry) =>
      Number(inquiry.id) === Number(inquiryId)
        ? {
            ...inquiry,
            status: result.inquiry.status,
            updated_at: result.inquiry.updatedAt,
          }
        : inquiry,
    ),
    act: [activity, ...(db.act || [])].slice(0, 300),
  };
  cachedDatabase = stateToCache;
  let warning = "";
  try {
    await saveLocalDB(stateToCache);
  } catch (error) {
    warning = `The email was sent and the server was updated, but the local cache could not be refreshed: ${error.message}`;
  }
  return { database: stateToCache, reply: result.reply, inquiry: result.inquiry, warning };
}

export function canAccessSystem(user) {
  return !!user && SYSTEM_ROLES.includes(user.role);
}

export function sessionUser(db) {
  const s = db.session;
  if (!s || s.exp <= Date.now()) return null;
  const user = db.users.find((u) => u.id === s.uid && u.active) || null;
  return canAccessSystem(user) ? user : null;
}

export function can(user, perm) {
  if (!canAccessSystem(user)) return false;
  if (perm === "any") return true;
  if (perm === "owner") return user.role === "owner";
  return user.role === "owner" || (Array.isArray(user.perms) && user.perms.includes(perm));
}

export function withLog(db, user, action, detail = "") {
  const entry = { at: now(), user: user?.name || "System", action, detail };
  return { ...db, act: [entry, ...(db.act || [])].slice(0, 300) };
}

const DARK = {
  "--bg": "#12171e", "--sf": "#1b222c", "--tx": "#e8edf3", "--mu": "#97a3b3", "--bd": "#2c3644",
  "--pr": "#4aa8e0", "--ok": "#1a8f5a", "--wn": "#c77700", "--dg": "#c0392b", "--sh": "0 0 0 transparent",
};
const THEME_KEY = "gai-theme";
const LIGHT = {
  "--bg": "#f5f7fa", "--sf": "#fff", "--tx": "#1b2430", "--mu": "#667085", "--bd": "#e1e6ee",
  "--pr": "#0e6ba8", "--ok": "#1a8f5a", "--wn": "#c77700", "--dg": "#c0392b", "--sh": "0 2px 10px #0001",
};

export function getStoredTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyTheme(theme) {
  const selectedTheme = theme === "dark" ? "dark" : "light";
  const colors = selectedTheme === "dark" ? DARK : LIGHT;
  document.documentElement.dataset.t = selectedTheme;
  Object.entries(colors).forEach(([name, value]) => document.documentElement.style.setProperty(name, value));
  try {
    localStorage.setItem(THEME_KEY, selectedTheme);
  } catch {
    // Theme styling still applies when browser storage is unavailable.
  }
}

export function download(name, text, type) {
  const a = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(new Blob([text], { type })),
    download: name,
  });
  document.body.append(a);
  a.click();
  a.remove();
}

export function exportCsv(name, rows) {
  download(
    name,
    "\ufeff" + rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n"),
    "text/csv",
  );
}
