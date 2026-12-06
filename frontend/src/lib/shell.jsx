import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ChartColumn,
  ClipboardList,
  Eye,
  EyeOff,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Package,
  Sun,
  UsersRound,
  Wallet,
  X,
} from "lucide-react";
import { apiConfigured, apiGetCurrentUser, apiGetMigrationStatus, apiImportLegacyState, apiLogin, apiLogout } from "./api.js";
import { CO, SESSION_MS, applyTheme, can, canAccessSystem, download, hash, loadDB, loadLocalDB, saveDB, sessionUser, withLog } from "./core.js";
import { Logo, useConfirm } from "./ui.jsx";
import { toast } from "./toast.jsx";

export const PAGES = {
  dash: {
    perm: "any",
    label: "Dashboard",
    href: "#/dashboard",
  },
  inv: {
    perm: "inventory",
    label: "Inventory",
    href: "#/inventory",
  },
  tx: {
    perm: "transactions",
    label: "Stock Movements",
    href: "#/transactions",
  },
  inq: {
    perm: "inquiries",
    label: "Customer Inquiries",
    href: "#/inquiries",
  },
  rep: {
    perm: "reports",
    label: "Reports & Analytics",
    href: "#/reports",
  },
  staff: {
    perm: "owner",
    label: "Employees",
    href: "#/staff",
  },
  pay: {
    perm: "owner",
    label: "Payroll",
    href: "#/payroll",
  },
  activity: {
    perm: "owner",
    label: "Activity Logs",
    href: "#/activity-log",
  },
};

export function ModuleHeading({ pageKey }) {
  const { label } = PAGES[pageKey];
  return (
    <div className="module-heading">
      <h1>{label}</h1>
    </div>
  );
}

const pageIcons = {
  "#/dashboard": LayoutDashboard,
  "#/inventory": Package,
  "#/transactions": ArrowLeftRight,
  "#/inquiries": MessageSquareText,
  "#/reports": ChartColumn,
  "#/staff": UsersRound,
  "#/payroll": Wallet,
  "#/activity-log": ClipboardList,
};

function LoginForm() {
  const [message, setMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [migration, setMigration] = useState(null);
  const [backupSaved, setBackupSaved] = useState(false);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const [migrationError, setMigrationError] = useState("");
  const fails = useRef({});

  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const email = form.email.value.trim().toLowerCase();
    const key = "l|" + email;
    const recent = (fails.current[key] = (fails.current[key] || []).filter((t) => Date.now() - t < 9e5));
    if (recent.length >= 8) return setMessage("Too many failed attempts. Please wait 15 minutes.");

    try {
      if (apiConfigured) {
        await apiLogin(email, form.password.value);
        const { user } = await apiGetCurrentUser();
        const status = await apiGetMigrationStatus();
        if (!status.complete) {
          setMigration({ user, localData: await loadLocalDB() });
          setMessage("");
          return;
        }
        const db = await loadDB();
        applyTheme(db.theme || "light");
        window.location.hash = "#/dashboard";
        return;
      }

      const db = await loadDB();
      const user = db.users.find((x) => x.email === email && x.active && canAccessSystem(x));
      if (!user || !user.pw || user.pw !== hash(form.password.value)) {
        recent.push(Date.now());
        return setMessage("Incorrect email or password.");
      }
      await saveDB(
        withLog({ ...db, session: { uid: user.id, exp: Date.now() + SESSION_MS } }, user, "LOGIN", "Password sign-in"),
      );
      window.location.hash = "#/dashboard";
    } catch (error) {
      setMessage(error.status === 401 ? "Incorrect email or password." : error.message);
    }
  }

  async function beginMigration() {
    if (!migration || migration.user.role !== "owner" || !backupSaved || migrationBusy) return;
    setMigrationBusy(true);
    setMigrationError("");
    try {
      await apiImportLegacyState(migration.localData);
      const db = await loadDB();
      applyTheme(db.theme || "light");
      window.location.hash = "#/dashboard";
    } catch (error) {
      setMigrationError(error.message);
    } finally {
      setMigrationBusy(false);
    }
  }

  async function switchMigrationAccount() {
    try {
      await apiLogout();
      setMigration(null);
      setBackupSaved(false);
      setMigrationError("");
    } catch (error) {
      setMigrationError(error.message);
    }
  }

  return (
    <div className="lw min-h-screen login-page">
      <div className="card w-full max-w-sm login-card">
        <header className="login-brand">
          <Logo size={144} alt="Nick's logo" className="login-logo" />
          <h1>Nicks Inventory System</h1>
          <p>Aluminum &amp; Glass Fabrication</p>
        </header>
        {migration ? (
          <div>
            <p>Signed in as {migration.user.email}.</p>
            {migration.user.role !== "owner" ? (
              <>
                <div className="msg">Only the system owner can migrate the existing browser data. Sign out and sign in with the owner account.</div>
                <button type="button" className="btn s w-full" onClick={switchMigrationAccount}>Sign out</button>
              </>
            ) : (
              <>
                <p>Before importing, download a backup of this browser's IndexedDB data. The file contains account records and legacy password hashes; keep it private.</p>
                <p>
                  Local records: {migration.localData.items.length} inventory items, {migration.localData.tx.length} stock movements, {migration.localData.emps.length} employees, {migration.localData.inq.length} inquiries.
                </p>
                {migrationError && <div className="msg">{migrationError}</div>}
                <p>
                  <button
                    type="button"
                    className="btn s w-full"
                    onClick={() => {
                      const backup = {
                        exportedAt: new Date().toISOString(),
                        application: "Glass & Aluminum Management System",
                        data: migration.localData,
                      };
                      download(
                        `gai-indexeddb-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
                        JSON.stringify(backup, null, 2),
                        "application/json",
                      );
                      setBackupSaved(true);
                    }}
                  >
                    Download IndexedDB backup
                  </button>
                </p>
                <p>
                  <button
                    type="button"
                    className="btn w-full"
                    disabled={!backupSaved || migrationBusy}
                    onClick={beginMigration}
                  >
                    {migrationBusy ? "Migrating data…" : "Import backup into PostgreSQL"}
                  </button>
                </p>
              </>
            )}
          </div>
        ) : (
          <>
            {message && <div className="msg">{message}</div>}
            <form onSubmit={submit}>
              <div className="fg !grid-cols-1">
                <label className="fl">
                  Email
                  <input name="email" type="email" required />
                </label>
                <label className="fl">
                  Password
                  <span className="login-password-field">
                    <input name="password" type={showPassword ? "text" : "password"} required />
                    <button
                      type="button"
                      className="login-password-toggle"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((visible) => !visible)}
                    >
                      {showPassword ? <Eye aria-hidden="true" size={18} /> : <EyeOff aria-hidden="true" size={18} />}
                    </button>
                  </span>
                </label>
              </div>
              <p>
                <button className="btn w-full">Sign in</button>
              </p>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

export function LoginPage() {
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    loadDB()
      .then((db) => {
        if (cancelled) return;
        applyTheme(db.theme || "light");
        if (sessionUser(db)) window.location.hash = "#/dashboard";
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="app-shell">
      {loadError && <div className="msg">Could not open the local database: {loadError}</div>}
      <LoginForm />
    </div>
  );
}

export function Sidebar({ user, pageKey, collapsed, menuOpen, onToggleCollapsed, onLogout, onNavigate }) {
  const link = (k) => {
    const page = PAGES[k];
    if (!page || !can(user, page.perm)) return null;
    const Icon = pageIcons[page.href];
    return (
      <a
        key={k}
        className="navlink"
        href={page.href}
        target="_top"
        title={collapsed ? page.label : undefined}
        aria-label={page.label}
        aria-current={k === pageKey ? "page" : undefined}
        onClick={onNavigate}
      >
        <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
        <span className="nav-label">{page.label}</span>
      </a>
    );
  };

  return (
    <div className="app-shell sidebar-scope">
      <aside className={`side${menuOpen ? " open" : ""}${collapsed ? " collapsed" : ""}`} id="side">
        <div className="side-head">
          <a className="brand" href="#/dashboard" aria-label={CO.name} title={collapsed ? CO.name : undefined}>
            <Logo size={36} />
            <span className="brand-copy">
              <span className="brand-label">{CO.name}</span>
              <span className="brand-caption">Business Management</span>
            </span>
          </a>
          <button
            className="btn s sm sidebar-toggle-btn"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden="true" size={18} strokeWidth={1.8} />
            ) : (
              <PanelLeftClose aria-hidden="true" size={18} strokeWidth={1.8} />
            )}
          </button>
        </div>
        <nav aria-label="Main navigation">
          <div className="nl">Main Menu</div>
          {link("dash")}
          {["inv", "tx", "inq", "rep"].map(link)}
          {can(user, "owner") && (
            <>
              <div className="nl">Management</div>
              {link("staff")}
              {link("pay")}
              {link("activity")}
            </>
          )}
        </nav>
        <div className="who">
          <b className="who-name">{user.name}</b>
          <span className="who-role capitalize">{user.role}</span>
          <button className="btn sm logout-btn" onClick={onLogout} aria-label="Log out" title="Log out">
            <LogOut aria-hidden="true" className="mr-2" size={16} strokeWidth={1.8} />
            <span className="logout-label">Log out</span>
          </button>
        </div>
      </aside>
    </div>
  );
}

// Builds a protected module page: session check, permission check, app shell, theme.
export function createModulePage(pageKey, Content) {
  const { perm } = PAGES[pageKey];

  return function ModulePage() {
    const [db, setDb] = useState(null);
    const [loadError, setLoadError] = useState("");
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [menuOpen, setMenuOpen] = useState(false);
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const [dialog, ask] = useConfirm();
    const user = db ? sessionUser(db) : null;
    const allowed = Boolean(user && can(user, perm));
    const theme = db?.theme || "light";

    useEffect(() => {
      let cancelled = false;
      setLoadError("");
      loadDB()
        .then((loaded) => {
          if (!cancelled) setDb(loaded);
        })
        .catch((error) => {
          if (!cancelled) setLoadError(error.message);
        });
      return () => {
        cancelled = true;
      };
    }, [loadAttempt]);

    useLayoutEffect(() => {
      if (db) applyTheme(theme);
    }, [db, theme]);

    useEffect(() => {
      if (!user || allowed) return undefined;
      toast("You do not have access to that page.", "error");
      const timer = setTimeout(() => {
        window.location.hash = "#/dashboard";
      }, 1200);
      return () => clearTimeout(timer);
    }, [user, allowed]);

    const commit = async (next) => {
      await saveDB(next);
      setDb(next);
    };

    async function logout() {
      if (!(await ask("Log out of the system?", "Log out"))) return;
      try {
        if (apiConfigured) {
          const next = withLog(db, user, "LOGOUT");
          await commit(next);
          await apiLogout();
          await commit({ ...next, session: null });
        } else {
          await commit({ ...withLog(db, user, "LOGOUT"), session: null });
        }
      } catch (error) {
        toast(`Could not save your changes: ${error.message}`, "error");
      }
    }

    const toggleTheme = async () => {
      try {
        await commit({ ...db, theme: db.theme === "dark" ? "light" : "dark" });
      } catch (error) {
        toast(`Could not save your changes: ${error.message}`, "error");
      }
    };

    if (loadError)
      return (
        <div className="app-shell">
          <main className="card">
            <h2>Could not open the local database</h2>
            <p>{loadError}</p>
            <button className="btn s" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>
              Retry
            </button>
          </main>
        </div>
      );
    if (!db)
      return (
        <div className="app-shell">
          <main className="card">
            <p>Loading local database…</p>
          </main>
        </div>
      );
    if (!user)
      return (
        <div className="app-shell">
          <LoginForm />
        </div>
      );
    if (!allowed) return <div className="app-shell" />;

    return (
      <div className="app-shell">
        <div className={`app min-h-screen${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
          <Sidebar
            user={user}
            pageKey={pageKey}
            collapsed={sidebarCollapsed}
            menuOpen={menuOpen}
            onToggleCollapsed={() => setSidebarCollapsed((collapsed) => !collapsed)}
            onNavigate={() => setMenuOpen(false)}
            onLogout={logout}
          />
          <div className="main">
            <header className="top">
              <button
                className="btn s sm menu-btn"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label={menuOpen ? "Close menu" : "Open menu"}
                aria-expanded={menuOpen}
                aria-controls="side"
              >
                {menuOpen ? (
                  <X aria-hidden="true" size={18} strokeWidth={1.8} />
                ) : (
                  <Menu aria-hidden="true" size={18} strokeWidth={1.8} />
                )}
              </button>
              <ModuleHeading pageKey={pageKey} />
              <span className="sp" />
              <button
                className="btn s sm"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              >
                {theme === "dark" ? (
                  <Sun aria-hidden="true" size={18} strokeWidth={1.8} />
                ) : (
                  <Moon aria-hidden="true" size={18} strokeWidth={1.8} />
                )}
              </button>
            </header>
            {menuOpen && (
              <button
                className="sidebar-backdrop"
                onClick={() => setMenuOpen(false)}
                aria-label="Close navigation"
                tabIndex={-1}
              />
            )}
            <div className="content">
              <div className="module-layout">
                <Content db={db} user={user} commit={commit} ask={ask} />
              </div>
            </div>
          </div>
        </div>
        {dialog}
      </div>
    );
  };
}
