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
  "Other Profile",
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
  "Door closers",
  "Screens",
  "Mesh",
  "Sealants",
  "Glazing",
  "Fasteners",
  "Tools",
  "Other accessory",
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
export const UNITS = ["piece", "meter", "feet", "sheet", "box", "roll", "tube", "set", "liter", "kilogram", "other"];
export const DEFAULT_UNIT_BY_CATEGORY = {
  Glass: "sheet",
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

export function seed() {
  const m = (id, code, name, category, unit, quantity, min_stock, cost_price, selling_price) => ({
    id, code, name, category, unit, quantity, min_stock, cost_price, selling_price, archived: 0,
  });
  const items = [
    m(1, "GLS-001", "Tempered glass 10mm", "Glass", "sheet", 24, 10, 2200, 3100),
    m(2, "GLS-002", "Clear mirror 5mm", "Glass", "sheet", 6, 8, 950, 1450),
    m(3, "ALU-001", "Aluminum profile 6m (white)", "Aluminum", "piece", 60, 20, 780, 1050),
    m(4, "ALU-002", "Sliding window frame set", "Aluminum", "set", 4, 5, 3200, 4600),
    m(5, "ACC-001", "Roller & track set", "Accessories", "set", 35, 15, 180, 320),
    m(6, "ACC-002", "Door handle (stainless)", "Accessories", "piece", 0, 10, 260, 450),
    m(7, "RUB-001", "Rubber gasket", "Accessories", "roll", 12, 5, 640, 900),
    m(8, "HRD-001", "Silicone sealant", "Accessories", "tube", 40, 24, 95, 160),
  ];
  const at = now();
  const tx = items
    .filter((i) => i.quantity > 0)
    .map((i, k) => ({
      id: k + 1, item_id: i.id, type: "in", quantity: i.quantity, unit: i.unit,
      unit_cost: i.cost_price, unit_price: i.selling_price, reason: "Opening stock",
      supplier: "", project_ref: "", user: "Owner", at,
    }))
    .reverse();
  const q = (id, name, contact, subject, message, kind, status) => ({
    id, name, contact, subject, message, kind, status, notes: "", at, updated_at: "",
  });
  return {
    items,
    tx,
    session: null,
    theme: "light",
    secretaryAccessVersion: 1,
    runs: [],
    pays: [],
    act: [{ at, user: "System", action: "SEED", detail: "Demo data created" }],
    users: [
      { id: 1, email: "owner@demo.com", name: "Owner", role: "owner", perms: [], pw: hash("owner123"), active: 1 },
      { id: 2, email: "secretary@demo.com", name: "Maria Santos", role: "secretary", perms: [], pw: hash("secret123"), active: 1, employee_id: 3 },
    ],
    inq: [
      q(1, "Ana Cruz", "0917 555 0101", "Quotation request", "Need 3 sliding windows, 1.2m x 1.5m each, for a house in Makati.", "quotation", "New"),
      q(2, "Ben Lim", "ben@example.com", "Shower enclosure price", "How much for a frameless tempered glass shower enclosure?", "inquiry", "New"),
      q(3, "Cafe Verde", "0928 555 0102", "Storefront glass", "We need a storefront replacement next month.", "quotation", "Contacted"),
    ],
    emps: [
      { id: 1, emp_no: "E-001", name: "Pedro Dizon", position: "Helper", status: "Active", pay_type: "daily", rate: 650 },
      { id: 2, emp_no: "E-002", name: "Lito Ramos", position: "Installer", status: "Active", pay_type: "daily", rate: 700 },
      { id: 3, emp_no: "E-003", name: "Maria Santos", position: "Secretary", status: "Active", pay_type: "daily", rate: 18000 },
    ],
  };
}

export function loadDB() {
  let db = null;
  try {
    db = JSON.parse(localStorage.getItem(KEY));
  } catch {}
  if (!db || !db.items) return seed();
  let changed = false;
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
  if (changed) saveDB(db);
  return db;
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

export function saveDB(db) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {}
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
const LIGHT = {
  "--bg": "#f5f7fa", "--sf": "#fff", "--tx": "#1b2430", "--mu": "#667085", "--bd": "#e1e6ee",
  "--pr": "#0e6ba8", "--ok": "#1a8f5a", "--wn": "#c77700", "--dg": "#c0392b", "--sh": "0 2px 10px #0001",
};

export function applyTheme(theme) {
  const colors = theme === "dark" ? DARK : LIGHT;
  document.documentElement.dataset.t = theme;
  Object.entries(colors).forEach(([name, value]) => document.documentElement.style.setProperty(name, value));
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
